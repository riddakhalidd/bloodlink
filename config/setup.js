// Creates the database, tables and demo data the first time the app starts.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { settings, database, timeZone } = require('./db');
const seed = require('./seed');
const upgrade = require('./upgrade');
const { hash } = require('../lib/password');

// The first admin. Online, the password must be chosen by you, so nobody can guess it.
async function addAdmin(connection) {
  await connection.query('INSERT INTO users SET ?', {
    role: 'admin', name: 'BloodLink Admin', city: 'Lahore',
    phone: process.env.ADMIN_PHONE || '03000000000',
    password_hash: await hash(process.env.ADMIN_PASSWORD || 'demo1234')
  });
}

async function setup({ reset = false } = {}) {
  if (process.env.NODE_ENV === 'production' && (process.env.ADMIN_PASSWORD || '').length < 8) {
    throw new Error('Set ADMIN_PASSWORD (at least 8 characters) before putting BloodLink online.');
  }
  const connection = await mysql.createConnection({ ...settings, multipleStatements: true });
  try {
    await connection.query(timeZone);
    const name = mysql.escapeId(database);
    if (reset) await connection.query(`DROP DATABASE IF EXISTS ${name}`);
    await connection.query(`CREATE DATABASE IF NOT EXISTS ${name} CHARACTER SET utf8mb4`);
    await connection.query(`USE ${name}`);
    const [tables] = await connection.query("SHOW TABLES LIKE 'request_overview'");
    if (tables.length) return await upgrade(connection);
    console.log('Setting up the database for the first time...');
    await connection.query(fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8'));
    await addAdmin(connection);
    if (process.env.DEMO_DATA !== 'false') await seed(connection);
  } finally {
    await connection.end();
  }
}

function explain(err) {
  if (err.code === 'ECONNREFUSED') return 'MySQL is not running. Start the MySQL80 service, then try again.';
  if (err.code === 'ER_ACCESS_DENIED_ERROR') return 'MySQL refused the login. Check DB_USER and DB_PASSWORD in the .env file.';
  return err.message;
}

module.exports = { setup, explain };

// "npm run reset" deletes everything and starts again with fresh demo data.
if (require.main === module) {
  setup({ reset: true })
    .then(() => { console.log('Done. The database is back to its demo data.'); process.exit(0); })
    .catch((err) => { console.error(explain(err)); process.exit(1); });
}
