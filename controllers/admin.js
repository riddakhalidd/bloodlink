const crypto = require('crypto');
const { pool, transaction } = require('../config/db');
const AppError = require('../lib/errors');
const password = require('../lib/password');
const notify = require('../lib/notify');
const { endSessions } = require('../lib/sessionStore');
const { closeRequest } = require('./requests');

async function findUser(id) {
  const [[user]] = await pool.query("SELECT id, name, role, active FROM users WHERE id = ? AND role <> 'admin'", [Number(id) || 0]);
  if (!user) throw new AppError(404, 'This account does not exist.');
  return user;
}

exports.verify = async (req, res) => {
  const user = await findUser(req.params.id);
  if (user.role !== 'hospital') throw new AppError(400, 'Only hospitals can be verified.');
  const verified = req.body?.verified === true;
  await pool.query('UPDATE users SET verified = ? WHERE id = ?', [verified, user.id]);
  if (verified) await notify(user.id, 'Your hospital is now verified. Donors will see a verified badge.', '/dashboard');
  res.json({ message: verified ? `${user.name} is verified.` : `${user.name} is no longer verified.` });
};

exports.setActive = async (req, res) => {
  const user = await findUser(req.params.id);
  const active = req.body?.active === true;
  await transaction(async (db) => {
    await db.query('UPDATE users SET active = ? WHERE id = ?', [active, user.id]);
    if (active) return;
    const [open] = await db.query("SELECT id FROM requests WHERE user_id = ? AND status = 'open'", [user.id]);
    for (const request of open) await closeRequest(db, request.id, 'cancelled');
    await db.query("UPDATE matches SET status = 'withdrawn' WHERE donor_id = ? AND status IN ('invited', 'offered')", [user.id]);
  });
  if (!active) await endSessions(user.id);
  res.json({ message: active ? `${user.name} can log in again.` : `${user.name} is blocked.` });
};

exports.resetPassword = async (req, res) => {
  const user = await findUser(req.params.id);
  const temporary = crypto.randomBytes(6).toString('base64url');
  await pool.query('UPDATE users SET password_hash = ?, must_change_password = TRUE, reset_requested = FALSE WHERE id = ?',
    [await password.hash(temporary), user.id]);
  await endSessions(user.id);
  res.json({ title: 'Temporary password', show: temporary, message: `Call ${user.name} on their registered number and read this out. It is shown only once. They must change it after logging in.` });
};

exports.removeRequest = async (req, res) => {
  await transaction(async (db) => {
    const [[request]] = await db.query('SELECT id, user_id, patient_name, status FROM requests WHERE id = ? FOR UPDATE', [Number(req.params.id) || 0]);
    if (!request || request.status !== 'open') throw new AppError(404, 'This request is not open.');
    await closeRequest(db, request.id, 'cancelled');
    await notify(request.user_id, `An admin closed your request for ${request.patient_name}.`, `/requests/${request.id}`, db);
  });
  res.json({ message: 'The request is closed.' });
};
