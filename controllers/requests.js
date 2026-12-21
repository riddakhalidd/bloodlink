// Blood requests and everything donors and owners can do with them.
const { pool, transaction } = require('../config/db');
const AppError = require('../lib/errors');
const notify = require('../lib/notify');
const { canGive, donorsFor, readiness, READY_SQL } = require('../lib/blood');
const { shortName } = require('../lib/format');
const { clean, digits, cityName, rules, check } = require('../lib/validate');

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
async function lock(db, id) {
  await db.query('SELECT id FROM requests WHERE id = ? FOR UPDATE', [toId(id)]);
  const [[request]] = await db.query('SELECT * FROM request_overview WHERE id = ?', [toId(id)]);
  if (!request) throw new AppError(404, 'This request does not exist.');
  return request;
}
async function lockOwn(db, id, user) {
  const request = await lock(db, id);
  if (request.user_id !== user.id) throw new AppError(403, 'Only the person who made this request can do this.');
  return request;
}

// Ends a request and tells every donor who was still waiting.
async function closeRequest(db, id, status) {
  const [waiting] = await db.query("SELECT donor_id FROM matches WHERE request_id = ? AND status IN ('offered', 'invited')", [id]);
  await db.query('UPDATE requests SET status = ? WHERE id = ?', [status, id]);
  await db.query("UPDATE matches SET status = 'released' WHERE request_id = ? AND status IN ('offered', 'invited')", [id]);
  for (const { donor_id } of waiting) {
    await notify(donor_id, status === 'cancelled'
      ? 'A request you were matched with was cancelled. You are free to help someone else.'
      : 'A request you were matched with now has enough blood. Thank you for stepping up.', link(id), db);
  }
}
exports.closeRequest = closeRequest;

exports.create = async (req, res) => {
  const values = readForm(req.body);
  const id = await transaction(async (db) => {
    const [r] = await db.query('INSERT INTO requests SET ?', { user_id: req.user.id, ...values });
    // Tell every donor nearby who can give right now.
    await db.query(
      `INSERT INTO notifications (user_id, message, link)
       SELECT u.id, ?, ? FROM users u JOIN donor_profiles d ON d.user_id = u.id
       WHERE u.active AND u.city = ? AND u.id <> ? AND d.blood_group IN (?) AND ${READY_SQL}`,
      [`${values.blood_group} blood is needed at ${values.hospital_name}, ${values.city}. You can help.`, link(r.insertId),
        values.city, req.user.id, donorsFor(values.blood_group)]);
    return r.insertId;
  });
  res.status(201).json({ message: 'Your request is live. Matching donors nearby have been told.', redirect: link(id) });
};

exports.update = async (req, res) => {
  const values = readForm(req.body);
  await transaction(async (db) => {
    const request = await lockOwn(db, req.params.id, req.user);
    if (request.status !== 'open') throw new AppError(409, 'This request is closed, so it cannot be edited.');
    const promised = request.donated + request.offered;
    if (values.units < promised) {
      throw new AppError(400, 'Please check the highlighted fields.', { units: `Donors have already given or offered ${promised}. Enter ${promised} or more.` });
    }
    if (promised && values.blood_group !== request.blood_group) {
      throw new AppError(400, 'Please check the highlighted fields.', { blood_group: 'Donors were already matched to this group. Make a new request instead.' });
    }
    await db.query('UPDATE requests SET ? WHERE id = ?', [values, request.id]);
    if (values.units === request.donated) return closeRequest(db, request.id, 'fulfilled');
    // Invited donors may no longer match after a group change.
    if (values.blood_group !== request.blood_group) {
      await db.query("UPDATE matches SET status = 'released' WHERE request_id = ? AND status = 'invited'", [request.id]);
    }
    const [offers] = await db.query("SELECT donor_id FROM matches WHERE request_id = ? AND status = 'offered'", [request.id]);
    for (const { donor_id } of offers) await notify(donor_id, 'The request you offered to help was updated. Please check the details.', link(request.id), db);
  });
  res.json({ message: 'Your request is updated.', redirect: link(req.params.id) });
};

exports.cancel = async (req, res) => {
  await transaction(async (db) => {
    const request = await lockOwn(db, req.params.id, req.user);
    if (request.status !== 'open') throw new AppError(409, 'This request is already closed.');
    await closeRequest(db, request.id, 'cancelled');
  });
  res.json({ message: 'Your request is cancelled.' });
};

exports.offer = async (req, res) => {
  const { user } = req;
  if (!user.isDonor) throw new AppError(403, 'Add your donor details first, from your profile.');
  await transaction(async (db) => {
    const request = await lock(db, req.params.id);
    // Locking the donor too stops two offers sent at the same time.
    const [[donor]] = await db.query('SELECT * FROM donor_profiles WHERE user_id = ? FOR UPDATE', [user.id]);
    if (request.user_id === user.id) throw new AppError(409, 'You cannot donate to your own request.');
    if (request.state !== 'open') throw new AppError(409, 'This request is no longer open.');
    if (!canGive(donor.blood_group, request.blood_group)) throw new AppError(409, `${donor.blood_group} blood cannot be given to a ${request.blood_group} patient.`);
    const state = readiness(donor);
    if (!state.ready && state.reason !== 'paused') throw new AppError(409, `${state.title}.`);
    const [[active]] = await db.query("SELECT request_id FROM matches WHERE donor_id = ? AND status = 'offered'", [user.id]);
    if (active) {
      throw new AppError(409, active.request_id === request.id ? 'You have already offered to help here.' : 'You already have an active offer. You can give one unit at a time.');
    }
    if (request.donated + request.offered >= request.units) throw new AppError(409, 'Enough donors have already offered. Thank you!');
    await db.query(`INSERT INTO matches (request_id, donor_id, status) VALUES (?, ?, 'offered')
                    ON DUPLICATE KEY UPDATE status = 'offered'`, [request.id, user.id]);
    await notify(request.user_id, `${user.name} offered to donate for ${request.patient_name}.`, link(request.id), db);
  });
  res.json({ message: 'Thank you! Call the contact number to agree on a time.' });
};

// Finds one match and checks that this person may change it.
async function lockMatch(db, id, user, side) {
  const [[match]] = await db.query('SELECT * FROM matches WHERE id = ?', [toId(id)]);
  if (!match) throw new AppError(404, 'This offer does not exist.');
  const request = await lock(db, match.request_id);
  const mine = side === 'donor' ? match.donor_id === user.id : request.user_id === user.id;
  if (!mine) throw new AppError(403, 'You cannot change this offer.');
  const [[fresh]] = await db.query('SELECT status FROM matches WHERE id = ? FOR UPDATE', [match.id]);
  return { match: { ...match, ...fresh }, request };
}
const expect = (match, status) => {
  if (match.status !== status) throw new AppError(409, 'This has already changed. Refresh the page to see the latest.');
};
const setStatus = (db, match, status) => db.query('UPDATE matches SET status = ? WHERE id = ?', [status, match.id]);

exports.withdraw = async (req, res) => {
  await transaction(async (db) => {
    const { match, request } = await lockMatch(db, req.params.id, req.user, 'donor');
    expect(match, 'offered');
    await setStatus(db, match, 'withdrawn');
    await notify(request.user_id, `${req.user.name} can no longer donate for ${request.patient_name}.`, link(request.id), db);
  });
  res.json({ message: 'Your offer is withdrawn.' });
};

exports.decline = async (req, res) => {
  await transaction(async (db) => {
    const { match } = await lockMatch(db, req.params.id, req.user, 'donor');
    expect(match, 'invited');
    await setStatus(db, match, 'declined');
  });
  res.json({ message: 'Invitation declined.' });
};

exports.release = async (req, res) => {
  await transaction(async (db) => {
    const { match, request } = await lockMatch(db, req.params.id, req.user, 'owner');
    expect(match, 'offered');
    await setStatus(db, match, 'released');
    await notify(match.donor_id, 'Your offer was closed by the requester. You are free to help someone else.', link(request.id), db);
  });
  res.json({ message: 'The offer is removed, so another donor can help.' });
};

exports.confirm = async (req, res) => {
  const done = await transaction(async (db) => {
    const { match, request } = await lockMatch(db, req.params.id, req.user, 'owner');
    expect(match, 'offered');
    if (request.status !== 'open') throw new AppError(409, 'This request is closed.');
    await db.query("UPDATE matches SET status = 'donated', donated_on = CURDATE() WHERE id = ?", [match.id]);
    await db.query('UPDATE donor_profiles SET last_donation = CURDATE() WHERE user_id = ?', [match.donor_id]);
    await notify(match.donor_id, 'Your donation is confirmed. Thank you for helping save a life!', link(request.id), db);
    const complete = request.donated + 1 >= request.units;
    if (complete) await closeRequest(db, request.id, 'fulfilled');
    return complete;
  });
  res.json({ message: done ? 'Donation confirmed. This request is complete!' : 'Donation confirmed.' });
};

exports.invite = async (req, res) => {
  await transaction(async (db) => {
    const request = await lockOwn(db, req.params.id, req.user);
    if (request.state !== 'open') throw new AppError(409, 'This request is no longer open.');
    const [[donor]] = await db.query(
      `SELECT u.id FROM users u JOIN donor_profiles d ON d.user_id = u.id
       WHERE u.id = ? AND u.active AND u.id <> ? AND d.blood_group IN (?) AND ${READY_SQL}`,
      [toId(req.body?.donor_id), req.user.id, donorsFor(request.blood_group)]);
    if (!donor) throw new AppError(409, 'This donor is not available any more.');
    const [[existing]] = await db.query('SELECT status FROM matches WHERE request_id = ? AND donor_id = ?', [request.id, donor.id]);
    if (existing) throw new AppError(409, 'You have already contacted this donor for this request.');
    await db.query("INSERT INTO matches (request_id, donor_id, status) VALUES (?, ?, 'invited')", [request.id, donor.id]);
    const from = req.user.role === 'hospital' ? req.user.name : shortName(req.user.name);
    await notify(donor.id, `${from} invited you to donate for a ${request.blood_group} request in ${request.city}.`, link(request.id), db);
  });
  res.json({ message: 'Invitation sent.' });
};
