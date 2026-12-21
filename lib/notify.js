const { pool } = require('../config/db');

const notify = (userId, message, link, db = pool) =>
  db.query('INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)', [userId, message.slice(0, 255), link]);

module.exports = notify;
