// Everything the pages need to show. These only read; they never change anything.
const { pool } = require('../config/db');
const AppError = require('../lib/errors');
const blood = require('../lib/blood');
const { shortName } = require('../lib/format');
const { publicRequest, privateDetails, matchedDonor, ownProfile } = require('../lib/present');
const { clean, cityName } = require('../lib/validate');

const PAGE_SIZE = 10;
const group = (value) => (blood.GROUPS.includes(value) ? value : '');
// "Lah" already finds Lahore while someone is typing.
const startsWith = (text) => `${text.replace(/[%_\\]/g, '\\$&')}%`;

function paging(req, total) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), pages);
  return { page, pages, total, offset: (page - 1) * PAGE_SIZE };
}

exports.me = (req, res) => res.json({ user: ownProfile(req.user) });

exports.home = async (req, res) => {
  const [urgent] = await pool.query("SELECT * FROM request_overview WHERE state = 'open' AND donated + offered < units ORDER BY needed_by, id LIMIT 3");
  const [[totals]] = await pool.query(`
    SELECT (SELECT COUNT(*) FROM donor_profiles d JOIN users u ON u.id = d.user_id WHERE u.active) AS donors,
           (SELECT COUNT(*) FROM matches WHERE status = 'donated') AS donations,
           (SELECT COUNT(DISTINCT city) FROM users WHERE active) AS cities,
           (SELECT COUNT(*) FROM request_overview WHERE state = 'open') AS open_requests`);
  res.json({ urgent: urgent.map(publicRequest), totals });
};

exports.requests = async (req, res) => {
  const where = ["state = 'open'"];
  const params = [];
  const chosen = group(req.query.group);
  const city = cityName(req.query.city);
  if (chosen) { where.push('blood_group = ?'); params.push(chosen); }
  if (city) { where.push('city LIKE ?'); params.push(startsWith(city)); }
  if (['1', '3', '7'].includes(req.query.within)) { where.push('needed_by <= CURDATE() + INTERVAL ? DAY'); params.push(Number(req.query.within)); }
  if (req.query.match === '1' && req.user?.isDonor) { where.push('blood_group IN (?)'); params.push([...(blood.GIVES_TO[req.user.blood_group] || []), '']); }
  const sql = `FROM request_overview WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [rows] = await pool.query(`SELECT * ${sql} ORDER BY needed_by, id LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, offset]);
  res.json({ requests: rows.map(publicRequest), pager });
};

exports.findRequest = async (id) => {
  const [[request]] = await pool.query('SELECT * FROM request_overview WHERE id = ?', [/^\d{1,9}$/.test(id) ? Number(id) : 0]);
  if (!request) throw new AppError(404, 'This request does not exist, or it was removed.');
  return request;
};

// One request, with as much detail as this person may see.
exports.request = async (req, res) => {
  const { user } = req;
  const request = await exports.findRequest(req.params.id);
  const isOwner = user?.id === request.user_id;
  const isAdmin = user?.role === 'admin';
  const [[match]] = user
    ? await pool.query('SELECT id, status, donated_on FROM matches WHERE request_id = ? AND donor_id = ?', [request.id, user.id]) : [[]];
  const [people] = isOwner || isAdmin ? await pool.query(
    `SELECT m.id, m.status, m.donated_on, u.name, u.phone, d.blood_group FROM matches m JOIN users u ON u.id = m.donor_id
     LEFT JOIN donor_profiles d ON d.user_id = u.id
     WHERE m.request_id = ? ORDER BY FIELD(m.status, 'offered', 'invited', 'donated', 'declined', 'withdrawn', 'released'), m.id`, [request.id]) : [[]];
  let activeElsewhere = false;
  if (user?.isDonor && request.state === 'open') {
    const [[other]] = await pool.query("SELECT 1 AS yes FROM matches WHERE donor_id = ? AND status = 'offered' AND request_id <> ?", [user.id, request.id]);
    activeElsewhere = Boolean(other);
  }
  const canSeeDetails = isOwner || isAdmin || ['offered', 'donated'].includes(match?.status);
  res.json({
    request: {
      ...publicRequest(request), note: request.note,
      owner_name: request.owner_role === 'hospital' || canSeeDetails ? request.owner_name : shortName(request.owner_name),
      ...(canSeeDetails ? privateDetails(request) : {})
    },
    isOwner, isAdmin, canSeeDetails, activeElsewhere, match: match || null,
    people: people.map((m) => matchedDonor(m, isAdmin)),
    donorGroups: blood.donorsFor(request.blood_group),
    compatible: Boolean(user?.isDonor) && blood.canGive(user.blood_group, request.blood_group),
    readiness: user?.isDonor ? blood.readiness(user) : null
  });
};

exports.donors = async (req, res) => {
  // Someone with an open request can choose it here and invite donors to it.
  const [mine] = req.user
    ? await pool.query("SELECT id, patient_name, blood_group, city FROM request_overview WHERE user_id = ? AND state = 'open' ORDER BY needed_by", [req.user.id]) : [[]];
  const chosen = mine.find((r) => String(r.id) === req.query.request) || null;
  const city = req.query.city === undefined && chosen ? chosen.city : cityName(req.query.city);
  const wanted = group(req.query.group);
  const where = [`u.active AND ${blood.READY_SQL} AND d.blood_group IN (?) AND u.id <> ?`];
  const params = [chosen ? blood.donorsFor(chosen.blood_group) : blood.GROUPS, req.user?.id || 0];
  if (wanted) { where.push('d.blood_group = ?'); params.push(wanted); }
  if (city) { where.push('u.city LIKE ?'); params.push(startsWith(city)); }
  const sql = `FROM users u JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.city, d.blood_group,
            (SELECT COUNT(*) FROM matches m WHERE m.donor_id = u.id AND m.status = 'donated') AS donations,
            (SELECT status FROM matches m WHERE m.donor_id = u.id AND m.request_id = ?) AS match_status
     ${sql} ORDER BY donations DESC, u.name LIMIT ? OFFSET ?`, [chosen?.id || 0, ...params, PAGE_SIZE, offset]);
  res.json({ donors: rows.map((d) => ({ ...d, name: shortName(d.name) })), mine, chosen, city, pager });
};

exports.community = async (req, res) => {
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && blood.ageFrom(v) !== null;
  const where = ["m.status = 'donated'"];
  const params = [];
  const wanted = group(req.query.group);
  if (wanted) { where.push('d.blood_group = ?'); params.push(wanted); }
  if (isDate(req.query.from)) { where.push('m.donated_on >= ?'); params.push(req.query.from); }
  if (isDate(req.query.to)) { where.push('m.donated_on <= ?'); params.push(req.query.to); }
  const sql = `FROM matches m JOIN users u ON u.id = m.donor_id JOIN requests r ON r.id = m.request_id
               LEFT JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [donations] = await pool.query(
    `SELECT u.name, u.active, d.blood_group, m.donated_on, r.city ${sql} ORDER BY m.donated_on DESC, m.id DESC LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, offset]);
  const [top] = await pool.query(
    `SELECT u.name, u.city, d.blood_group, COUNT(*) AS units, RANK() OVER (ORDER BY COUNT(*) DESC) AS place
     FROM matches m JOIN users u ON u.id = m.donor_id JOIN donor_profiles d ON d.user_id = u.id
     WHERE m.status = 'donated' AND u.active GROUP BY u.id ORDER BY units DESC, MAX(m.donated_on) DESC LIMIT 5`);
  res.json({
    donations: donations.map(({ active, ...d }) => ({ ...d, name: active ? shortName(d.name) : 'Former member' })),
    top: top.map((d) => ({ ...d, name: shortName(d.name), tier: blood.tier(d.units) })), pager
  });
};

const ownRequest = (r) => ({ ...publicRequest(r), ...privateDetails(r) });

exports.dashboard = async (req, res) => {
  const { user } = req;
  const [rows] = await pool.query(
    "SELECT * FROM request_overview WHERE user_id = ? ORDER BY FIELD(state, 'open', 'expired', 'fulfilled', 'cancelled'), IF(state = 'open', needed_by, NULL), id DESC", [user.id]);
  const requests = rows.map(ownRequest);

  if (user.role === 'hospital') {
    const open = requests.filter((r) => r.state === 'open');
    const need = blood.GROUPS.map((g) => ({ label: g, value: open.filter((r) => r.blood_group === g).reduce((sum, r) => sum + r.units - r.donated, 0) }));
    const [counts] = await pool.query(
      `SELECT DATE_FORMAT(m.donated_on, '%Y-%m') AS month, COUNT(*) AS n FROM matches m JOIN requests r ON r.id = m.request_id
       WHERE r.user_id = ? AND m.status = 'donated' AND m.donated_on >= DATE_FORMAT(CURDATE() - INTERVAL 5 MONTH, '%Y-%m-01') GROUP BY month`, [user.id]);
    const months = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 5 + i);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      return { label: d.toLocaleDateString('en-GB', { month: 'short' }), value: counts.find((r) => r.month === key)?.n || 0 };
    });
    return res.json({ requests, need, months });
  }

  const data = { requests, readiness: null, active: null, invites: [], matching: [], history: [] };
  if (user.isDonor) {
    data.readiness = blood.readiness(user);
    const [links] = await pool.query(
      `SELECT m.status AS match_status, m.donated_on, r.* FROM matches m JOIN request_overview r ON r.id = m.request_id
       WHERE m.donor_id = ? ORDER BY m.donated_on DESC, m.id DESC`, [user.id]);
    const pick = (test) => links.filter(test).map((l) => ({ ...publicRequest(l), donated_on: l.donated_on }));
    [data.active = null] = pick((l) => l.match_status === 'offered');
    data.invites = pick((l) => l.match_status === 'invited' && l.state === 'open');
    data.history = pick((l) => l.match_status === 'donated');
    if (data.readiness.ready && !data.active) {
      const [matching] = await pool.query(
        `SELECT * FROM request_overview r WHERE state = 'open' AND donated + offered < units AND user_id <> ? AND blood_group IN (?)
           AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.request_id = r.id AND m.donor_id = ? AND m.status IN ('invited', 'declined'))
         ORDER BY city = ? DESC, needed_by LIMIT 4`, [user.id, blood.GIVES_TO[user.blood_group], user.id, user.city]);
      data.matching = matching.map(publicRequest);
    }
  }
  res.json(data);
};

exports.profile = (req, res) => res.json({ readiness: req.user.isDonor ? blood.readiness(req.user) : null });

exports.adminUsers = async (req, res) => {
  const q = clean(req.query.q).slice(0, 60);
  const where = ["u.role <> 'admin'", "u.phone NOT LIKE 'deleted-%'"];
  const params = [];
  if (q) { where.push('(u.name LIKE ? OR u.phone LIKE ? OR u.city LIKE ?)'); params.push(...Array(3).fill(`%${startsWith(q)}`)); }
  const show = { hospitals: "u.role = 'hospital'", people: "u.role = 'person'", blocked: 'NOT u.active', resets: 'u.reset_requested' };
  if (Object.hasOwn(show, req.query.show)) where.push(show[req.query.show]);
  const sql = `FROM users u LEFT JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [users] = await pool.query(
    `SELECT u.id, u.role, u.name, u.phone, u.city, u.address, u.verified, u.active, u.reset_requested, d.blood_group
     ${sql} ORDER BY u.reset_requested DESC, (u.role = 'hospital' AND NOT u.verified) DESC, u.id DESC LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, offset]);
  const [[totals]] = await pool.query(`
    SELECT (SELECT COUNT(*) FROM users WHERE role = 'hospital' AND NOT verified AND active) AS unverified,
           (SELECT COUNT(*) FROM users WHERE reset_requested) AS resets,
           (SELECT COUNT(*) FROM request_overview WHERE state = 'open') AS open_requests,
           (SELECT COUNT(*) FROM donor_profiles d JOIN users u ON u.id = d.user_id WHERE u.active) AS donors`);
  res.json({ users, totals, pager });
};
