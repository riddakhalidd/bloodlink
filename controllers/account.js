// Registering, logging in and managing your own account.
const { pool, transaction } = require('../config/db');
const AppError = require('../lib/errors');
const password = require('../lib/password');
const { clean, digits, cityName, rules, check } = require('../lib/validate');
const { loginLimit } = require('../middleware/security');
const { endSessions } = require('../lib/sessionStore');
const { closeRequest } = require('./requests');
const { readiness } = require('../lib/blood');

const personRules = { name: rules.text('Full name', 100), phone: rules.mobile, cnic: rules.cnic, city: rules.text('City', 50), password: rules.password };
const donorRules = { blood_group: rules.donorGroup, dob: rules.donorDob, gender: rules.gender, last_donation: rules.optionalPastDate };
const donorValues = (b) => ({ blood_group: b.blood_group, dob: b.dob, gender: b.gender, last_donation: clean(b.last_donation) || null, share_phone: b.share_phone === true });

function startSession(req, userId) {
  return new Promise((resolve, reject) => {
    // A new session id after login stops session fixation.
    req.session.regenerate((err) => {
      if (err) return reject(err);
      req.session.userId = userId;
      req.session.save((e) => (e ? reject(e) : resolve()));
    });
  });
}

// Turns MySQL's "duplicate" error into a message beside the right field.
function duplicate(err) {
  if (err.code !== 'ER_DUP_ENTRY') return err;
  const field = err.message.includes('cnic') ? 'cnic' : 'phone';
  return new AppError(409, 'Please check the highlighted fields.', {
    [field]: `This ${field === 'cnic' ? 'CNIC' : 'phone number'} already has an account.`
  });
}

async function createUser(req, user, donor) {
  const b = req.body;
  const password_hash = await password.hash(b.password);
  const id = await transaction(async (db) => {
    const [r] = await db.query('INSERT INTO users SET ?', { ...user, name: clean(b.name), phone: digits(b.phone), city: cityName(b.city), password_hash });
    if (donor) await db.query('INSERT INTO donor_profiles SET ?', { user_id: r.insertId, ...donor });
    return r.insertId;
  }).catch((err) => { throw duplicate(err); });
  await startSession(req, id);
}

exports.registerDonor = async (req, res) => {
  check(req.body, { ...personRules, ...donorRules });
  await createUser(req, { role: 'person', cnic: clean(req.body.cnic) }, donorValues(req.body));
  res.status(201).json({ message: 'Welcome to BloodLink! Your donor account is ready.', redirect: '/dashboard' });
};

exports.registerRequester = async (req, res) => {
  check(req.body, personRules);
  await createUser(req, { role: 'person', cnic: clean(req.body.cnic) });
  res.status(201).json({ message: 'Welcome to BloodLink! You can request blood now.', redirect: '/requests/new' });
};

exports.login = async (req, res) => {
  check(req.body, { phone: rules.text('Phone number', 20), password: rules.text('Password', 200) });
  const phone = digits(req.body.phone);
  const key = `${req.ip} ${phone}`;
  loginLimit.check(key);

  const [[user]] = await pool.query('SELECT id, name, role, password_hash, active FROM users WHERE phone = ?', [phone]);
  const correct = await password.matches(req.body.password, user?.password_hash);
  if (!user || !correct) {
    loginLimit.fail(key);
    throw new AppError(401, 'That phone number and password do not match.');
  }
  if (!user.active) throw new AppError(403, 'This account is blocked. Please contact the BloodLink admin.');
  loginLimit.clear(key);
  await startSession(req, user.id);
  // Only follow links inside this site.
  const next = /^\/(?![/\\])[\w\-/?=&%.]*$/.test(req.body.next ?? '') ? req.body.next : null;
  res.json({ message: `Welcome back, ${user.name}!`, redirect: next || (user.role === 'admin' ? '/admin' : '/dashboard') });
};

exports.logout = (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ message: 'You are logged out.', redirect: '/' });
  });
};

exports.requestReset = async (req, res) => {
  check(req.body, { phone: rules.phone });
  await pool.query("UPDATE users SET reset_requested = TRUE WHERE phone = ? AND active AND role <> 'admin'", [digits(req.body.phone)]);
  // Same answer either way, so nobody can find out who has an account.
  res.json({ message: 'If this number has an account, an admin will call it with a temporary password.', redirect: '/login' });
};

exports.updateProfile = async (req, res) => {
  check(req.body, { name: rules.text('Name', 100), phone: rules.mobile, city: rules.text('City', 50) });
  const values = { name: clean(req.body.name), phone: digits(req.body.phone), city: cityName(req.body.city) };
  await pool.query('UPDATE users SET ? WHERE id = ?', [values, req.user.id]).catch((err) => { throw duplicate(err); });
  res.json({ message: 'Your details are saved.' });
};

// Creates the donor profile, or updates it.
exports.saveDonor = async (req, res) => {
  check(req.body, donorRules);
  const values = donorValues(req.body);
  if (req.user.isDonor) {
    const [[last]] = await pool.query('SELECT MAX(donated_on) AS day FROM donations WHERE donor_id = ?', [req.user.id]);
    if (last.day && (!values.last_donation || values.last_donation < last.day)) {
      throw new AppError(400, 'Please check the highlighted fields.', { last_donation: `BloodLink recorded a donation on ${last.day}. This date cannot be earlier.` });
    }
  }
  await pool.query('INSERT INTO donor_profiles SET ? ON DUPLICATE KEY UPDATE ?', [{ user_id: req.user.id, ...values }, values]);
  res.json(req.user.isDonor
    ? { message: 'Your donor details are saved.' }
    : { message: 'Thank you! You are now a BloodLink donor.', redirect: '/dashboard' });
};

// "I donated today" starts the rest time, so families stop calling. Undo works on the same day.
exports.donated = async (req, res) => {
  if (!req.user.isDonor) throw new AppError(403, 'Add your donor details first, from your profile.');
  await transaction(async (db) => {
    const [[donor]] = await db.query('SELECT * FROM donor_profiles WHERE user_id = ? FOR UPDATE', [req.user.id]);
    const state = readiness(donor);
    if (!state.ready && state.reason !== 'paused') throw new AppError(409, `${state.title}.`);
    await db.query('INSERT INTO donations SET donor_id = ?, donated_on = CURDATE(), city = ?, previous_donation = ?', [req.user.id, req.user.city, donor.last_donation]);
    await db.query('UPDATE donor_profiles SET last_donation = CURDATE() WHERE user_id = ?', [req.user.id]);
  });
  res.status(201).json({ message: 'Thank you for helping save a life! Your rest time starts today.' });
};
exports.undoDonated = async (req, res) => {
  await transaction(async (db) => {
    const [[row]] = await db.query('SELECT id, previous_donation FROM donations WHERE donor_id = ? AND donated_on = CURDATE() FOR UPDATE', [req.user.id]);
    if (!row) throw new AppError(409, 'There is no donation from today to undo.');
    await db.query('DELETE FROM donations WHERE id = ?', [row.id]);
    await db.query('UPDATE donor_profiles SET last_donation = ? WHERE user_id = ?', [row.previous_donation, req.user.id]);
  });
  res.json({ message: 'Undone. You are back on the donor list.' });
};

exports.setSharing = async (req, res) => {
  if (!req.user.isDonor) throw new AppError(403, 'Only donors can do this.');
  const share = req.body?.share === true;
  await pool.query('UPDATE donor_profiles SET share_phone = ? WHERE user_id = ?', [share, req.user.id]);
  res.json({ message: share ? 'Families with a matching request can now call you.' : 'Your number is hidden again.' });
};

exports.setAvailability = async (req, res) => {
  if (!req.user.isDonor) throw new AppError(403, 'Only donors can do this.');
  const available = req.body?.available === true;
  await pool.query('UPDATE donor_profiles SET available = ? WHERE user_id = ?', [available, req.user.id]);
  res.json({ message: available ? 'You will get donation requests again.' : 'Paused. You will not get donation requests.' });
};

exports.changePassword = async (req, res) => {
  check(req.body, { current: rules.text('Current password', 200), password: rules.password });
  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [req.user.id]);
  if (!(await password.matches(req.body.current, row.password_hash))) {
    throw new AppError(400, 'Please check the highlighted fields.', { current: 'This is not your current password.' });
  }
  if (req.body.current === req.body.password) {
    throw new AppError(400, 'Please check the highlighted fields.', { password: 'Choose a password that is different from the current one.' });
  }
  await pool.query('UPDATE users SET password_hash = ?, must_change_password = FALSE WHERE id = ?',
    [await password.hash(req.body.password), req.user.id]);
  await endSessions(req.user.id, req.sessionID);
  res.json({ message: 'Your password is changed.' });
};

// Removes personal details but keeps donation records, which belong to the patients' history too.
exports.deleteAccount = async (req, res) => {
  const { id, role } = req.user;
  if (role === 'admin') throw new AppError(403, 'The admin account cannot be deleted here.');
  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE id = ?', [id]);
  if (!(await password.matches(req.body?.confirm_password, row.password_hash))) {
    throw new AppError(400, 'Please check the highlighted fields.', { confirm_password: 'This is not your password.' });
  }
  await transaction(async (db) => {
    const [open] = await db.query("SELECT id FROM requests WHERE user_id = ? AND status = 'open'", [id]);
    for (const request of open) await closeRequest(db, request.id, 'cancelled');
    await db.query('DELETE FROM donor_profiles WHERE user_id = ?', [id]);
    await db.query('DELETE FROM notifications WHERE user_id = ?', [id]);
    await db.query("UPDATE requests SET patient_name = 'Removed', contact_phone = '', note = NULL WHERE user_id = ?", [id]);
    await db.query(`UPDATE users SET name = 'Former member', phone = CONCAT('deleted-', id), cnic = NULL,
                    password_hash = '', active = FALSE WHERE id = ?`, [id]);
  });
  await endSessions(id);
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ message: 'Your account is deleted.', redirect: '/' });
  });
};
