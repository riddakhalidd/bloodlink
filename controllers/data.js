// Everything the pages need to show. These only read; they never change anything.
const { pool } = require('../config/db');
const AppError = require('../lib/errors');
const blood = require('../lib/blood');
const { shortName } = require('../lib/format');
const { publicRequest, privateDetails, ownProfile } = require('../lib/present');
const { clean, cityName } = require('../lib/validate');

const PAGE_SIZE = 10;
const DONATIONS = '(SELECT COUNT(*) FROM donations n WHERE n.donor_id = u.id) AS donations';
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
  const [[totals]] = await pool.query(`
    SELECT (SELECT COUNT(*) FROM donor_profiles d JOIN users u ON u.id = d.user_id WHERE u.active) AS donors,
           (SELECT COUNT(*) FROM donations) AS donations,
           (SELECT COUNT(DISTINCT city) FROM users WHERE active) AS cities`);
  res.json({ totals });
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

// Matching donors for one request, with the numbers of those who agreed to share them.
// "quiet" counts the others. They get an alert and can call the family themselves.
async function donorsToCall(request, { group: wanted = '', city = '', limit, offset = 0 }) {
  const where = [`u.active AND ${blood.READY_SQL} AND d.blood_group IN (?) AND u.id <> ?`];
  const params = [blood.donorsFor(request.blood_group), request.user_id];
  if (wanted) { where.push('d.blood_group = ?'); params.push(wanted); }
  if (city) { where.push('u.city LIKE ?'); params.push(startsWith(city)); }
  const sql = `FROM users u JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[count]] = await pool.query(`SELECT COALESCE(SUM(d.share_phone), 0) AS total, COALESCE(SUM(NOT d.share_phone), 0) AS quiet ${sql}`, params);
  const from = typeof offset === 'function' ? offset(Number(count.total)) : offset;
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.city, u.phone, d.blood_group, ${DONATIONS} ${sql} AND d.share_phone
     ORDER BY d.blood_group = ? DESC, donations DESC, u.name LIMIT ? OFFSET ?`, [...params, request.blood_group, limit, from]);
  return { donors: rows.map((d) => ({ ...d, name: shortName(d.name) })), total: Number(count.total), quiet: Number(count.quiet) };
}

// One request, with as much detail as this person may see.
exports.request = async (req, res) => {
  const { user } = req;
  const request = await exports.findRequest(req.params.id);
  const isOwner = user?.id === request.user_id;
  const isAdmin = user?.role === 'admin';
  const open = request.state === 'open';
  const compatible = Boolean(user?.isDonor) && blood.canGive(user.blood_group, request.blood_group);
  const readiness = user?.isDonor ? blood.readiness(user) : null;
  const canCall = !isOwner && open && compatible && (readiness.ready || readiness.reason === 'paused');
  res.json({
    request: {
      ...publicRequest(request), note: request.note,
      owner_name: isOwner || isAdmin ? request.owner_name : shortName(request.owner_name),
      ...(isOwner || isAdmin ? privateDetails(request) : {}),
      ...(canCall ? { contact_phone: request.contact_phone } : {})
    },
    isOwner, isAdmin, canCall, compatible, readiness,
    donorGroups: blood.donorsFor(request.blood_group),
    nearby: isOwner && open ? await donorsToCall(request, { city: request.city, limit: 6 }) : null
  });
};

exports.donors = async (req, res) => {
  // Someone with an open request can choose it here to see whom they can call.
  const [mine] = req.user
    ? await pool.query("SELECT id, user_id, patient_name, blood_group, city, hospital_name, needed_by FROM request_overview WHERE user_id = ? AND state = 'open' ORDER BY needed_by", [req.user.id]) : [[]];
  const chosen = mine.find((r) => String(r.id) === req.query.request) || null;
  const city = req.query.city === undefined && chosen ? chosen.city : cityName(req.query.city);
  const wanted = group(req.query.group);
  if (chosen) {
    let pager;
    const found = await donorsToCall(chosen, { group: wanted, city, limit: PAGE_SIZE, offset: (total) => { const { offset, ...rest } = paging(req, total); pager = rest; return offset; } });
    return res.json({ donors: found.donors, quiet: found.quiet, mine, chosen, city, pager });
  }
  // Everyone else sees who is ready, but no numbers.
  const where = [`u.active AND ${blood.READY_SQL} AND u.id <> ?`];
  const params = [req.user?.id || 0];
  if (wanted) { where.push('d.blood_group = ?'); params.push(wanted); }
  if (city) { where.push('u.city LIKE ?'); params.push(startsWith(city)); }
  const sql = `FROM users u JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [rows] = await pool.query(`SELECT u.id, u.name, u.city, d.blood_group, ${DONATIONS} ${sql} ORDER BY donations DESC, u.name LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, offset]);
  res.json({ donors: rows.map((d) => ({ ...d, name: shortName(d.name) })), quiet: 0, mine, chosen, city, pager });
};

exports.community = async (req, res) => {
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '') && blood.ageFrom(v) !== null;
  const where = ['TRUE'];
  const params = [];
  const wanted = group(req.query.group);
  if (wanted) { where.push('d.blood_group = ?'); params.push(wanted); }
  if (isDate(req.query.from)) { where.push('n.donated_on >= ?'); params.push(req.query.from); }
  if (isDate(req.query.to)) { where.push('n.donated_on <= ?'); params.push(req.query.to); }
  const sql = `FROM donations n JOIN users u ON u.id = n.donor_id
               LEFT JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [donations] = await pool.query(
    `SELECT u.name, u.active, d.blood_group, n.donated_on, n.city ${sql} ORDER BY n.donated_on DESC, n.id DESC LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, offset]);
  const [top] = await pool.query(
    `SELECT u.name, u.city, d.blood_group, COUNT(*) AS units, RANK() OVER (ORDER BY COUNT(*) DESC) AS place
     FROM donations n JOIN users u ON u.id = n.donor_id JOIN donor_profiles d ON d.user_id = u.id
     WHERE u.active GROUP BY u.id ORDER BY units DESC, MAX(n.donated_on) DESC LIMIT 5`);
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

  const data = { requests, readiness: null, matching: [], history: [] };
  if (user.isDonor) {
    data.readiness = blood.readiness(user);
    [data.history] = await pool.query('SELECT donated_on, city, donated_on = CURDATE() AS today FROM donations WHERE donor_id = ? ORDER BY donated_on DESC', [user.id]);
    if (data.readiness.ready) {
      const [matching] = await pool.query(
        `SELECT * FROM request_overview r WHERE state = 'open' AND user_id <> ? AND blood_group IN (?)
         ORDER BY city = ? DESC, needed_by LIMIT 4`, [user.id, blood.GIVES_TO[user.blood_group], user.city]);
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
  const show = { donors: 'd.user_id IS NOT NULL', requesters: 'd.user_id IS NULL', blocked: 'NOT u.active', resets: 'u.reset_requested' };
  if (Object.hasOwn(show, req.query.show)) where.push(show[req.query.show]);
  const sql = `FROM users u LEFT JOIN donor_profiles d ON d.user_id = u.id WHERE ${where.join(' AND ')}`;
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total ${sql}`, params);
  const { offset, ...pager } = paging(req, total);
  const [users] = await pool.query(
    `SELECT u.id, u.role, u.name, u.phone, u.city, u.active, u.reset_requested, d.blood_group
     ${sql} ORDER BY u.reset_requested DESC, u.id DESC LIMIT ? OFFSET ?`, [...params, PAGE_SIZE, offset]);
  const [[totals]] = await pool.query(`
    SELECT (SELECT COUNT(*) FROM users WHERE role = 'person' AND active) AS accounts,
           (SELECT COUNT(*) FROM users WHERE reset_requested) AS resets,
           (SELECT COUNT(*) FROM request_overview WHERE state = 'open') AS open_requests,
           (SELECT COUNT(*) FROM donor_profiles d JOIN users u ON u.id = d.user_id WHERE u.active) AS donors`);
  res.json({ users, totals, pager });
};
