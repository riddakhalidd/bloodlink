// Keeps logins in MySQL, so restarting the server does not log everyone out.
const { Store } = require('express-session');
const { pool } = require('../config/db');

class MySqlStore extends Store {
  constructor() {
    super();
    setInterval(() => pool.query('DELETE FROM sessions WHERE expires_at < NOW()').catch(() => {}), 3600000).unref();
  }
  get(sid, done) {
    pool.query('SELECT data FROM sessions WHERE sid = ? AND expires_at > NOW()', [sid])
      .then(([[row]]) => done(null, row ? JSON.parse(row.data) : null), done);
  }
  set(sid, session, done) {
    const seconds = Math.round((session.cookie.originalMaxAge ?? 86400000) / 1000);
    pool.query(`INSERT INTO sessions (sid, data, expires_at) VALUES (?, ?, NOW() + INTERVAL ? SECOND)
                ON DUPLICATE KEY UPDATE data = VALUES(data), expires_at = VALUES(expires_at)`,
    [sid, JSON.stringify(session), seconds]).then(() => done?.(), (err) => done?.(err));
  }
  touch(sid, session, done) { this.set(sid, session, done); }
  destroy(sid, done) { pool.query('DELETE FROM sessions WHERE sid = ?', [sid]).then(() => done?.(), (err) => done?.(err)); }
}
// Logs an account out everywhere, for example after its password changes.
const endSessions = (userId, exceptSid = '') =>
  pool.query("DELETE FROM sessions WHERE JSON_EXTRACT(data, '$.userId') = ? AND sid <> ?", [userId, exceptSid]);

module.exports = { MySqlStore, endSessions };
