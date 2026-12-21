// Updates a database made by an older version, which still had hospital accounts. Runs once, then does nothing.
const fs = require('fs');
const path = require('path');

module.exports = async function upgrade(db) {
  const [old] = await db.query("SHOW COLUMNS FROM users LIKE 'verified'");
  if (!old.length) return;
  console.log('Removing hospital accounts from the database...');

  // The demo hospitals become the demo requesters from seed.js, so their requests stay.
  const demo = [
    ['City Care Hospital', '0420000001', 'Kashif Shah', '03000000103', '00000-0000103-1'],
    ['Hope Medical Centre', '0210000002', 'Nida Zubair', '03000000104', '00000-0000104-1'],
    ['Green Valley Clinic', '0510000003', 'Omar Akram', '03000000105', '00000-0000105-1']
  ];
  for (const [hospital, oldPhone, name, phone, cnic] of demo) {
    await db.query("UPDATE IGNORE users SET name = ?, phone = ?, cnic = ? WHERE role = 'hospital' AND name = ? AND phone = ?", [name, phone, cnic, hospital, oldPhone]);
  }
  await db.query("UPDATE notifications SET message = REPLACE(message, 'City Care Hospital invited', 'Kashif S. invited')");
  await db.query("DELETE FROM notifications WHERE message LIKE 'Your hospital is now verified%'");
  // Any other hospital account becomes a normal account and keeps its requests.
  await db.query("UPDATE users SET role = 'person' WHERE role = 'hospital'");

  const schema = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
  await db.query(schema.slice(schema.indexOf('CREATE VIEW')).replace('CREATE VIEW', 'CREATE OR REPLACE VIEW'));
  await db.query("ALTER TABLE users DROP COLUMN address, DROP COLUMN verified, MODIFY role ENUM('person', 'admin') NOT NULL");
};
