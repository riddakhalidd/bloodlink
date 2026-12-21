// Updates a database made by an older version. Each step runs only if it is still needed.
const fs = require('fs');
const path = require('path');

const schema = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
const newView = (db) => db.query(schema.slice(schema.indexOf('CREATE VIEW')).replace('CREATE VIEW', 'CREATE OR REPLACE VIEW'));
const hasColumn = async (db, table, column) => (await db.query(`SHOW COLUMNS FROM ${table} LIKE '${column}'`))[0].length > 0;
const hasTable = async (db, table) => (await db.query(`SHOW TABLES LIKE '${table}'`))[0].length > 0;

// Version 3 had hospital accounts.
async function removeHospitals(db) {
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
  await db.query("DELETE FROM notifications WHERE message LIKE 'Your hospital is now verified%'");
  // Any other hospital account becomes a normal account and keeps its requests.
  await db.query("UPDATE users SET role = 'person' WHERE role = 'hospital'");
  await newView(db);
  await db.query("ALTER TABLE users DROP COLUMN address, DROP COLUMN verified, MODIFY role ENUM('person', 'admin') NOT NULL");
}

// Version 4 had offers and invitations. Now families call donors, and each side records its own part.
async function removeMatches(db) {
  console.log('Changing offers and invitations to phone calls...');
  if (!(await hasColumn(db, 'donor_profiles', 'share_phone'))) {
    // Real donors joined when numbers were private, so they must turn sharing on themselves. Only the demo donors start with it on.
    await db.query('ALTER TABLE donor_profiles ADD COLUMN share_phone BOOLEAN NOT NULL DEFAULT FALSE');
    await db.query("UPDATE donor_profiles d JOIN users u ON u.id = d.user_id SET d.share_phone = TRUE WHERE u.cnic LIKE '00000-%' AND u.name <> 'Noor Fatima'");
  }
  if (!(await hasColumn(db, 'requests', 'received'))) {
    await db.query('ALTER TABLE requests ADD COLUMN received INT NOT NULL DEFAULT 0 AFTER units, ADD CHECK (received BETWEEN 0 AND units)');
  }
  await db.query("UPDATE requests r SET received = LEAST(r.units, (SELECT COUNT(*) FROM matches m WHERE m.request_id = r.id AND m.status = 'donated'))");
  if (!(await hasTable(db, 'donations'))) {
    await db.query(schema.match(/CREATE TABLE donations \([\s\S]*?\n\);/)[0]);
  }
  await db.query(`INSERT IGNORE INTO donations (donor_id, donated_on, city)
    SELECT m.donor_id, m.donated_on, r.city FROM matches m JOIN requests r ON r.id = m.request_id WHERE m.status = 'donated' AND m.donated_on IS NOT NULL`);
  await db.query("DELETE FROM notifications WHERE message LIKE '%invited you to donate%' OR message LIKE '%offered to donate for%' OR message LIKE '%can no longer donate for%'");
  // Donors who had promised to help are asked to call.
  await db.query(`INSERT INTO notifications (user_id, message, link)
    SELECT m.donor_id, 'You offered to help. Please open this request and call the family.', CONCAT('/requests/', m.request_id)
    FROM matches m JOIN requests r ON r.id = m.request_id WHERE m.status = 'offered' AND r.status = 'open'`);
  await newView(db);
  await db.query('DROP TABLE matches');
}

module.exports = async function upgrade(db) {
  if (await hasColumn(db, 'users', 'verified')) await removeHospitals(db);
  if (await hasTable(db, 'matches')) await removeMatches(db);
};
