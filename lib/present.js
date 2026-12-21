// Decides which fields leave the server. The browser only ever receives what this person may see.
const { shortName } = require('./format');

// Safe for everyone, even without an account.
const publicRequest = (r) => ({
  id: r.id, blood_group: r.blood_group, units: r.units, donated: r.donated, offered: r.offered,
  hospital_name: r.hospital_name, city: r.city, needed_by: r.needed_by, state: r.state, status: r.status,
  owner_role: r.owner_role, owner_verified: Boolean(r.owner_verified)
});

// Only for the owner, an admin, and donors who offered to help.
const privateDetails = (r) => ({
  patient_name: r.patient_name, patient_age: r.patient_age, patient_gender: r.patient_gender, contact_phone: r.contact_phone
});

// A donor on the owner's list. The full name and number appear only after the donor offers.
const matchedDonor = (m, isAdmin) => ({
  id: m.id, status: m.status, donated_on: m.donated_on, blood_group: m.blood_group,
  name: isAdmin || ['offered', 'donated'].includes(m.status) ? m.name : shortName(m.name),
  phone: m.status === 'offered' ? m.phone : null
});

// The logged-in person's own details, for the menu and profile page.
const ownProfile = (u) => u && ({
  id: u.id, role: u.role, name: u.name, phone: u.phone, city: u.city, address: u.address, verified: Boolean(u.verified),
  cnic: u.cnic ? `*****-*****${u.cnic.slice(-4)}` : null, unread: u.unread, must_change_password: Boolean(u.must_change_password),
  isDonor: u.isDonor, blood_group: u.blood_group, dob: u.dob, gender: u.gender, last_donation: u.last_donation
});

module.exports = { publicRequest, privateDetails, matchedDonor, ownProfile };
