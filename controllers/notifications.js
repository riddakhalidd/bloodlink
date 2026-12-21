const { pool } = require('../config/db');

exports.list = async (req, res) => {
  const [items] = await pool.query('SELECT id, message, link, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', [req.user.id]);
  res.json({ items });
};
exports.count = (req, res) => res.json({ unread: req.user.unread });
// "last" is the newest alert the person has seen, so one that arrives in between still counts as new.
exports.read = async (req, res) => {
  await pool.query('UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND id <= ?', [req.user.id, Number(req.body?.last) || 0]);
  res.json({ message: 'Marked as read.' });
};
