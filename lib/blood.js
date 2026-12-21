// Blood group and donor rules, used by every part of the app.
const GROUPS = ['O-', 'O+', 'A-', 'A+', 'B-', 'B+', 'AB-', 'AB+'];

// Red cells: who each group can give to.
const GIVES_TO = {
  'O-': GROUPS,
  'O+': ['O+', 'A+', 'B+', 'AB+'],
  'A-': ['A-', 'A+', 'AB-', 'AB+'],
  'A+': ['A+', 'AB+'],
  'B-': ['B-', 'B+', 'AB-', 'AB+'],
  'B+': ['B+', 'AB+'],
  'AB-': ['AB-', 'AB+'],
  'AB+': ['AB+']
};
const canGive = (donor, patient) => (GIVES_TO[donor] || []).includes(patient);
const donorsFor = (patient) => GROUPS.filter((g) => canGive(g, patient));

// Rest between whole blood donations: 12 weeks for men, 16 for everyone else (the safer gap).
const restDays = (gender) => (gender === 'male' ? 84 : 112);
// The same rule in SQL, for a query that joins donor_profiles as d.
const READY_SQL = `d.available AND d.blood_group <> 'unknown'
  AND TIMESTAMPDIFF(YEAR, d.dob, CURDATE()) BETWEEN 18 AND 65
  AND (d.last_donation IS NULL OR d.last_donation <= CURDATE() - INTERVAL IF(d.gender = 'male', 84, 112) DAY)`;

const toDate = (text) => new Date(`${text}T00:00:00`);
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const daysFromToday = (text) => Math.round((toDate(text) - today()) / 86400000);

function ageFrom(dob) {
  const birth = toDate(dob);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob || '') || Number.isNaN(birth.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  if (now.getMonth() < birth.getMonth() || (now.getMonth() === birth.getMonth() && now.getDate() < birth.getDate())) age--;
  return age;
}

// Can this donor give today? If not, why, and how long is left?
function readiness(donor) {
  const age = ageFrom(donor.dob);
  if (age < 18 || age > 65) return { ready: false, reason: 'age', title: 'Donors must be 18 to 65 years old' };
  if (donor.blood_group === 'unknown') return { ready: false, reason: 'group', title: 'Add your blood group to be matched' };
  const total = restDays(donor.gender);
  const left = donor.last_donation ? total + daysFromToday(donor.last_donation) : 0;
  if (left > 0) return { ready: false, reason: 'resting', title: `You can donate again in ${left} day${left === 1 ? '' : 's'}`, left, total };
  if (!donor.available) return { ready: false, reason: 'paused', title: 'You have paused donation requests' };
  return { ready: true, title: 'You are ready to donate' };
}

const tier = (units) => (units >= 10 ? 'Gold' : units >= 5 ? 'Silver' : 'Bronze');

module.exports = { GROUPS, GIVES_TO, canGive, donorsFor, READY_SQL, ageFrom, daysFromToday, readiness, tier };
