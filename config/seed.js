// Demo data. Every name, CNIC and phone number here is made up.
const { hash } = require('../lib/password');

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

module.exports = async function seed(db) {
  const password = await hash('demo1234');
  const addUser = async (role, name, phone, city, extra = {}) => {
    const [r] = await db.query('INSERT INTO users SET ?', { role, name, phone, city, password_hash: password, ...extra });
    return r.insertId;
  };
  const cnic = (n) => `00000-${String(n).padStart(7, '0')}-1`;

  const donors = {};
  const people = [
    // name, group, gender, birth date, city, days since last donation
    ['Sara Malik', 'O-', 'female', '1998-04-12', 'Lahore', 150],
    ['Hamza Tariq', 'O+', 'male', '1995-09-30', 'Lahore', 100],
    ['Ayesha Noor', 'A+', 'female', '2000-01-22', 'Karachi', 44],
    ['Usman Sheikh', 'B+', 'male', '1992-07-08', 'Islamabad', 32],
    ['Zainab Raza', 'AB+', 'female', '1999-11-17', 'Lahore', 6],
    ['Bilal Aslam', 'A-', 'male', '1990-03-03', 'Karachi', null],
    ['Maryam Iqbal', 'O+', 'female', '2001-06-25', 'Lahore', null],
    ['Danish Farooq', 'B-', 'male', '1994-12-14', 'Faisalabad', 200],
    ['Hassan Mir', 'O-', 'male', '1989-02-19', 'Karachi', 130],
    ['Noor Fatima', 'A+', 'female', '1997-08-05', 'Lahore', null],
    ['Talha Saeed', 'B+', 'male', '1996-10-11', 'Lahore', 95],
    ['Iqra Yousaf', 'AB-', 'female', '1993-05-27', 'Islamabad', null],
    ['Saad Rehman', 'O+', 'male', '1991-01-09', 'Lahore', 1],
    ['Amna Waqar', 'O-', 'female', '1996-04-30', 'Lahore', 1],
    ['Junaid Alvi', 'A+', 'male', '1988-09-16', 'Karachi', 1]
  ];
  for (const [i, [name, group, gender, dob, city, since]] of people.entries()) {
    const id = await addUser('person', name, `030${String(i + 1).padStart(8, '0')}`, city, { cnic: cnic(i + 1) });
    donors[name] = id;
    await db.query('INSERT INTO donor_profiles SET ?', {
      user_id: id, blood_group: group, gender, dob, last_donation: since === null ? null : day(-since)
    });
  }

  const ali = await addUser('person', 'Ali Khan', '03000000101', 'Lahore', { cnic: cnic(101) });
  const hira = await addUser('person', 'Hira Saleem', '03000000102', 'Karachi', { cnic: cnic(102) });
  const cityCare = await addUser('hospital', 'City Care Hospital', '0420000001', 'Lahore', { address: '12 Demo Road', verified: true });
  const hope = await addUser('hospital', 'Hope Medical Centre', '0210000002', 'Karachi', { address: '45 Sample Street', verified: true });
  const green = await addUser('hospital', 'Green Valley Clinic', '0510000003', 'Islamabad', { address: '7 Example Avenue' });

  const addRequest = async (owner, patient, age, gender, group, units, hospital, city, neededIn, createdAgo, status = 'open', note = null) => {
    const [r] = await db.query('INSERT INTO requests SET ?', {
      user_id: owner, patient_name: patient, patient_age: age, patient_gender: gender, blood_group: group, units,
      hospital_name: hospital, city, contact_phone: '03000000200', needed_by: day(neededIn), status, note,
      created_at: `${day(-createdAgo)} 09:30:00`
    });
    return r.insertId;
  };
  const addMatch = (request, donor, status, ago = null) => db.query('INSERT INTO matches SET ?', {
    request_id: request, donor_id: donors[donor], status, donated_on: ago === null ? null : day(-ago)
  });

  // Finished requests
  const past = [
    [cityCare, 'Ahmed Raza', 34, 'male', 'O+', 1, 'City Care Hospital', 'Lahore', 100, [['Hamza Tariq', 100]]],
    [hope, 'Nadia Hussain', 27, 'female', 'A+', 1, 'Hope Medical Centre', 'Karachi', 44, [['Ayesha Noor', 44]]],
    [green, 'Imran Yousaf', 52, 'male', 'B+', 1, 'Green Valley Clinic', 'Islamabad', 32, [['Usman Sheikh', 32]]],
    [cityCare, 'Sana Javed', 19, 'female', 'AB+', 1, 'City Care Hospital', 'Lahore', 6, [['Zainab Raza', 6]]],
    [cityCare, 'Adeel Zafar', 29, 'male', 'O-', 1, 'City Care Hospital', 'Lahore', 150, [['Sara Malik', 150]]],
    [cityCare, 'Lubna Aziz', 47, 'female', 'B+', 1, 'City Care Hospital', 'Lahore', 95, [['Talha Saeed', 95]]],
    [ali, 'Yasir Khan', 61, 'male', 'B-', 1, 'City Care Hospital', 'Lahore', 200, [['Danish Farooq', 200]]],
    [hope, 'Farah Zubair', 45, 'female', 'O-', 1, 'Hope Medical Centre', 'Karachi', 130, [['Hassan Mir', 130]]],
    [cityCare, 'Rehan Akbar', 38, 'male', 'O+', 1, 'City Care Hospital', 'Lahore', 290, [['Sara Malik', 290]]]
  ];
  for (const [owner, patient, age, gender, group, units, hospital, city, ago, gifts] of past) {
    const id = await addRequest(owner, patient, age, gender, group, units, hospital, city, 2 - ago, ago + 2, 'fulfilled');
    for (const [donor, days] of gifts) await addMatch(id, donor, 'donated', days);
  }

  // Open requests
  await addRequest(cityCare, 'Fahad Nawaz', 41, 'male', 'O-', 2, 'City Care Hospital', 'Lahore', 1, 0, 'open', 'Surgery is planned for tomorrow afternoon. Please come to the blood bank on the ground floor.');
  const kamran = await addRequest(cityCare, 'Kamran Shah', 60, 'male', 'O+', 4, 'City Care Hospital', 'Lahore', 3, 2);
  await addRequest(hira, 'Rabia Anwar', 8, 'female', 'A-', 1, 'Hope Medical Centre', 'Karachi', 2, 0);
  await addRequest(ali, 'Baby Hassan', 0, 'male', 'B+', 1, 'City Care Hospital', 'Lahore', 5, 0, 'open', 'For my nephew. Thank you for any help.');
  await addRequest(green, 'Mehwish Akram', 31, 'female', 'AB-', 2, 'Green Valley Clinic', 'Islamabad', 6, 1);
  const salman = await addRequest(hope, 'Salman Butt', 55, 'male', 'A+', 3, 'Hope Medical Centre', 'Karachi', 9, 2);
  await addMatch(kamran, 'Saad Rehman', 'donated', 1);
  await addMatch(kamran, 'Amna Waqar', 'donated', 1);
  await addMatch(salman, 'Junaid Alvi', 'donated', 1);
  await addMatch(kamran, 'Maryam Iqbal', 'offered');
  await addMatch(kamran, 'Hamza Tariq', 'invited');

  await db.query('INSERT INTO notifications (user_id, message, link) VALUES ?', [[
    [donors['Hamza Tariq'], 'City Care Hospital invited you to donate for an O+ request in Lahore.', `/requests/${kamran}`],
    [cityCare, 'Maryam Iqbal offered to donate for Kamran Shah.', `/requests/${kamran}`]
  ]]);
};
