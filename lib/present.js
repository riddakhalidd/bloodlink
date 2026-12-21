// Decides which fields leave the server. The browser only ever receives what this person may see.

// Safe for everyone, even without an account.
const publicRequest = (r) => ({
  id: r.id, blood_group: r.blood_group, units: r.units, received: r.received,
  hospital_name: r.hospital_name, city: r.city, needed_by: r.needed_by, state: r.state, status: r.status
});

// Only for the owner and an admin. A donor who can help also gets contact_phone (see controllers/data.js).
const privateDetails = (r) => ({
  patient_name: r.patient_name, patient_age: r.patient_age, patient_gender: r.patient_gender, contact_phone: r.contact_phone
});

// The logged-in person's own details, for the menu and profile page.
const ownProfile = (u) => u && ({
  id: u.id, role: u.role, name: u.name, phone: u.phone, city: u.city,
  cnic: u.cnic ? `*****-*****${u.cnic.slice(-4)}` : null, unread: u.unread, must_change_password: Boolean(u.must_change_password),
  isDonor: u.isDonor, blood_group: u.blood_group, dob: u.dob, gender: u.gender, last_donation: u.last_donation, share_phone: Boolean(u.share_phone)
});

module.exports = { publicRequest, privateDetails, ownProfile };
