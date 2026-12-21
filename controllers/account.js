// Registering, logging in and managing your own account.
const { pool, transaction } = require('../config/db');
const AppError = require('../lib/errors');
const password = require('../lib/password');
const { clean, digits, cityName, rules, check } = require('../lib/validate');
const { loginLimit } = require('../middleware/security');
const { endSessions } = require('../lib/sessionStore');
const { closeRequest } = require('./requests');

const personRules = { name: rules.text('Full name', 100), phone: rules.mobile, cnic: rules.cnic, city: rules.text('City', 50), password: rules.password };
const donorRules = { blood_group: rules.donorGroup, dob: rules.donorDob, gender: rules.gender, last_donation: rules.optionalPastDate };
const donorValues = (b) => ({ blood_group: b.blood_group, dob: b.dob, gender: b.gender, last_donation: clean(b.last_donation) || null });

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

exports.registerHospital = async (req, res) => {
  check(req.body, {
    name: rules.text('Hospital name', 100), phone: rules.phone, city: rules.text('City', 50),
    address: rules.text('Address', 255), password: rules.password
  });
  await createUser(req, { role: 'hospital', address: clean(req.body.address) });
  res.status(201).json({ message: 'Your hospital is registered. An admin will verify it soon.', redirect: '/dashboard' });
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
  const hospital = req.user.role === 'hospital';
  check(req.body, {
    name: rules.text('Name', 100), phone: hospital ? rules.phone : rules.mobile, city: rules.text('City', 50),
    ...(hospital ? { address: rules.text('Address', 255) } : {})
  });
  const values = { name: clean(req.body.name), phone: digits(req.body.phone), city: cityName(req.body.city) };
  if (hospital) {
    values.address = clean(req.body.address);
    // A verified hospital that changes its name must be checked again.
    if (values.name !== req.user.name) values.verified = false;
  }
  await pool.query('UPDATE users SET ? WHERE id = ?', [values, req.user.id]).catch((err) => { throw duplicate(err); });
  res.json({ message: 'Your details are saved.' });
};

// Creates the donor profile, or updates it.
exports.saveDonor = async (req, res) => {
  check(req.body, donorRules);
  const values = donorValues(req.body);
  if (req.user.isDonor) {
    const [[busy]] = await pool.query("SELECT 1 FROM matches WHERE donor_id = ? AND status = 'offered'", [req.user.id]);
    if (busy && values.blood_group !== req.user.blood_group) {
      throw new AppError(409, 'Finish or withdraw your current offer before changing your blood group.');
    }
    const [[last]] = await pool.query("SELECT MAX(donated_on) AS day FROM matches WHERE donor_id = ? AND status = 'donated'", [req.user.id]);
    if (last.day && (!values.last_donation || values.last_donation < last.day)) {
      throw new AppError(400, 'Please check the highlighted fields.', { last_donation: `BloodLink recorded a donation on ${last.day}. This date cannot be earlier.` });
    }
  }
  await pool.query('INSERT INTO donor_profiles SET ? ON DUPLICATE KEY UPDATE ?', [{ user_id: req.user.id, ...values }, values]);
  res.json(req.user.isDonor
    ? { message: 'Your donor details are saved.' }
    : { message: 'Thank you! You are now a BloodLink donor.', redirect: '/dashboard' });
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
    await db.query("UPDATE matches SET status = 'withdrawn' WHERE donor_id = ? AND status IN ('invited', 'offered')", [id]);
    await db.query('DELETE FROM donor_profiles WHERE user_id = ?', [id]);
    await db.query('DELETE FROM notifications WHERE user_id = ?', [id]);
    await db.query("UPDATE requests SET patient_name = 'Removed', contact_phone = '', note = NULL WHERE user_id = ?", [id]);
    await db.query(`UPDATE users SET name = 'Former member', phone = CONCAT('deleted-', id), cnic = NULL, address = NULL,
                    password_hash = '', verified = FALSE, active = FALSE WHERE id = ?`, [id]);
  });
  await endSessions(id);
  req.session.destroy(() => {
    res.clearCookie('connect.sid');
    res.json({ message: 'Your account is deleted.', redirect: '/' });
  });
};
