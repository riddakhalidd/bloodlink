const AppError = require('../lib/errors');

// Tells the browser to only run and load files from this site.
function headers(req, res, next) {
  res.set({
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin'
  });
  next();
}

// Stops other websites from sending actions with a visitor's login (CSRF).
function sameSite(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  let ok = !origin;
  try { ok ||= new URL(origin).host === req.get('host'); } catch { /* "null" or broken origin */ }
  next(ok ? undefined : new AppError(403, 'This action must come from the BloodLink website.'));
}

// Slows down password guessing: 8 wrong tries, then a 10 minute wait.
const tries = new Map();
const WAIT = 10 * 60 * 1000;
setInterval(() => { for (const [k, t] of tries) if (Date.now() > t.until) tries.delete(k); }, WAIT).unref();
const loginLimit = {
  check(key) {
    const t = tries.get(key);
    if (t && t.count >= 8 && Date.now() < t.until) throw new AppError(429, 'Too many tries. Please wait 10 minutes and try again.');
  },
  fail(key) {
    const old = tries.get(key);
    tries.set(key, { count: old && Date.now() < old.until ? old.count + 1 : 1, until: Date.now() + WAIT });
  },
  clear: (key) => tries.delete(key)
};

module.exports = { headers, sameSite, loginLimit };
