const { pool } = require('../config/db');
const AppError = require('../lib/errors');

// Loads the logged-in user fresh on every request, so a blocked account stops working at once.
async function loadUser(req, res, next) {
  req.user = null;
  if (req.session.userId) {
    const [[user]] = await pool.query(
      `SELECT u.id, u.role, u.name, u.phone, u.cnic, u.city, u.address, u.verified, u.must_change_password,
              d.blood_group, d.dob, d.gender, d.available, d.last_donation,
              (SELECT COUNT(*) FROM notifications n WHERE n.user_id = u.id AND NOT n.is_read) AS unread
       FROM users u LEFT JOIN donor_profiles d ON d.user_id = u.id
       WHERE u.id = ? AND u.active`, [req.session.userId]);
    if (user) req.user = { ...user, isDonor: Boolean(user.blood_group) };
  }
  next();
}

const wants = (req) => (req.originalUrl.startsWith('/api') ? 'json' : 'page');

// allow() = any account. allow('hospital') = only that role.
const allow = (...roles) => (req, res, next) => {
  if (!req.user) {
    if (wants(req) === 'json') throw new AppError(401, 'Please log in first.');
    return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
  }
  if (roles.length && !roles.includes(req.user.role)) throw new AppError(403, 'Your account cannot open this page or do this.');
  if (req.user.must_change_password && wants(req) === 'page' && req.path !== '/profile') return res.redirect('/profile');
  next();
};

module.exports = { loadUser, allow };
