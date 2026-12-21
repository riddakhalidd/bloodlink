const mysql = require('mysql2/promise');

const host = process.env.DB_HOST || 'localhost';

// These hosts are on this computer or on the hosting company's private network.
const isPrivate = ['localhost', '127.0.0.1'].includes(host) || host.endsWith('.railway.internal');

const settings = {
  host,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD,
  dateStrings: true, // keep dates as 'YYYY-MM-DD' so time zones cannot shift them
  allowPublicKeyRetrieval: isPrivate,
  // A database reached over the internet needs an encrypted connection: set DB_SSL=true.
  ...(process.env.DB_SSL === 'true' ? { ssl: { minVersion: 'TLSv1.2', rejectUnauthorized: true } } : {})
};
const database = process.env.DB_NAME || 'bloodlink_app';
const pool = mysql.createPool({ ...settings, database, connectionLimit: 10 });

// Makes MySQL use the same clock as the server, so both agree on which day "today" is.
const minutes = -new Date().getTimezoneOffset();
const two = (n) => String(Math.floor(Math.abs(n))).padStart(2, '0');
const timeZone = `SET time_zone = '${minutes < 0 ? '-' : '+'}${two(minutes / 60)}:${two(minutes % 60)}'`;
pool.on('connection', (connection) => connection.query(timeZone));

// Runs several queries as one: if any of them fails, none of them count.
async function transaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (err) {
    await connection.rollback();
    throw err;
  } finally {
    connection.release();
  }
}

module.exports = { pool, transaction, settings, database, timeZone };
