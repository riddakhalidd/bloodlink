// Blood requests: posting, editing, marking blood as received, and cancelling.
const { transaction } = require('../config/db');
const AppError = require('../lib/errors');
const { donorsFor, READY_SQL } = require('../lib/blood');
const { clean, digits, cityName, rules, check } = require('../lib/validate');

const MAX_OPEN = 3; // keeps one person from collecting many donors' numbers with fake requests
const link = (id) => `/requests/${id}`;
const toId = (value) => (/^\d{1,9}$/.test(value) ? Number(value) : 0);

function readForm(body) {
  check(body, {
    patient_name: rules.text('Patient name', 100),
    patient_age: rules.whole('Age', 0, 120),
    patient_gender: rules.gender,
    blood_group: rules.patientGroup,
    units: rules.whole('Units', 1, 10),
    hospital_name: rules.text('Hospital', 120),
    city: rules.text('City', 50),
    contact_phone: rules.phone,
    needed_by: rules.neededBy,
    note: rules.optionalText('Note', 500)
  });
  return {
    patient_name: clean(body.patient_name), patient_age: Number(body.patient_age), patient_gender: body.patient_gender,
    blood_group: body.blood_group, units: Number(body.units), hospital_name: clean(body.hospital_name),
    city: cityName(body.city), contact_phone: digits(body.contact_phone), needed_by: body.needed_by, note: clean(body.note) || null
  };
}

// Locks the request row, so two people cannot change it at the same moment.
async function lockOwn(db, id, user) {
  await db.query('SELECT id FROM requests WHERE id = ? FOR UPDATE', [toId(id)]);
  const [[request]] = await db.query('SELECT * FROM request_overview WHERE id = ?', [toId(id)]);
  if (!request) throw new AppError(404, 'This request does not exist.');
  if (request.user_id !== user.id) throw new AppError(403, 'Only the person who made this request can do this.');
  return request;
}

// Alerts that nobody has read yet are removed when a request closes or changes.
const clearAlerts = (db, id) => db.query('DELETE FROM notifications WHERE link = ? AND NOT is_read', [link(id)]);

// Tells every matching donor in the same city who can give right now.
async function alertDonors(db, id, request, ownerId) {
  await clearAlerts(db, id);
  await db.query(
    `INSERT INTO notifications (user_id, message, link)
     SELECT u.id, ?, ? FROM users u JOIN donor_profiles d ON d.user_id = u.id
     WHERE u.active AND u.city = ? AND u.id <> ? AND d.blood_group IN (?) AND ${READY_SQL}`,
    [`${request.blood_group} blood is needed at ${request.hospital_name}, ${request.city}. You can help.`, link(id),
      request.city, ownerId, donorsFor(request.blood_group)]);
}

async function closeRequest(db, id, status) {
  await db.query('UPDATE requests SET status = ? WHERE id = ?', [status, id]);
  await clearAlerts(db, id);
}
exports.closeRequest = closeRequest;

exports.create = async (req, res) => {
  const values = readForm(req.body);
  const id = await transaction(async (db) => {
    await db.query('SELECT id FROM users WHERE id = ? FOR UPDATE', [req.user.id]);
    const [[{ open }]] = await db.query("SELECT COUNT(*) AS open FROM request_overview WHERE user_id = ? AND state = 'open'", [req.user.id]);
    if (open >= MAX_OPEN) throw new AppError(409, `You already have ${MAX_OPEN} open requests. Close one before posting another.`);
    const [r] = await db.query('INSERT INTO requests SET ?', { user_id: req.user.id, ...values });
    await alertDonors(db, r.insertId, values, req.user.id);
    return r.insertId;
  });
  res.status(201).json({ message: 'Your request is live. Now call a donor.', redirect: link(id) });
};

exports.update = async (req, res) => {
  const values = readForm(req.body);
  await transaction(async (db) => {
    const request = await lockOwn(db, req.params.id, req.user);
    if (request.status !== 'open') throw new AppError(409, 'This request is closed, so it cannot be edited.');
    if (values.units < request.received) {
      throw new AppError(400, 'Please check the highlighted fields.', { units: `You have already received ${request.received}. Enter ${request.received} or more.` });
    }
    if (request.received && values.blood_group !== request.blood_group) {
      throw new AppError(400, 'Please check the highlighted fields.', { blood_group: 'Blood was already received for this group. Make a new request instead.' });
    }
    await db.query('UPDATE requests SET ? WHERE id = ?', [values, request.id]);
    if (values.units === request.received) return closeRequest(db, request.id, 'fulfilled');
    const newDonors = values.blood_group !== request.blood_group || values.city !== request.city || request.state === 'expired';
    if (newDonors) await alertDonors(db, request.id, values, req.user.id);
  });
  res.json({ message: 'Your request is updated.', redirect: link(req.params.id) });
};

// The requester counts each unit as it arrives. The last one completes the request.
// "was" is the number on their screen, so pressing twice by mistake cannot count twice.
exports.received = async (req, res) => {
  const { was, received } = req.body ?? {};
  const request = await transaction(async (db) => {
    const r = await lockOwn(db, req.params.id, req.user);
    if (r.status === 'cancelled') throw new AppError(409, 'This request is cancelled.');
    if (was !== r.received) throw new AppError(409, 'This has already changed. Refresh the page to see the latest.');
    if (!Number.isInteger(received) || Math.abs(received - was) !== 1 || received < 0 || received > r.units) throw new AppError(400, 'That number is not possible.');
    await db.query("UPDATE requests SET received = ?, status = 'open' WHERE id = ?", [received, r.id]);
    if (received === r.units) await closeRequest(db, r.id, 'fulfilled');
    return r;
  });
  let message = `${received} of ${request.units} units received.`;
  if (received === request.units) message = 'All the blood has arrived. Your request is complete!';
  if (received < was) message = `Undone. ${message}`;
  res.json({ message });
};

exports.cancel = async (req, res) => {
  await transaction(async (db) => {
    const request = await lockOwn(db, req.params.id, req.user);
    if (request.status !== 'open') throw new AppError(409, 'This request is already closed.');
    await closeRequest(db, request.id, 'cancelled');
  });
  res.json({ message: 'Your request is cancelled.' });
};
