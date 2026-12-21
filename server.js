require('dotenv').config({ quiet: true });
const path = require('path');
const compression = require('compression');
const express = require('express');
const session = require('express-session');
const { sendPage, version, prepare } = require('./lib/pages');
const { setup, explain } = require('./config/setup');
const { MySqlStore } = require('./lib/sessionStore');
const { headers, sameSite } = require('./middleware/security');
const { loadUser } = require('./middleware/auth');
const AppError = require('./lib/errors');

const app = express();
const production = process.env.NODE_ENV === 'production';
app.disable('x-powered-by');
if (production) app.set('trust proxy', 1);

app.use(compression()); // smaller files
app.use(headers);
// CSS and JS have a version in their address (see lib/pages.js), so browsers can safely keep them for a year.
app.use('/v/:version', (req, res, next) => {
  req.keep = production && req.params.version === version;
  next();
}, express.static(path.join(__dirname, 'public'), {
  setHeaders: (res) => res.set('Cache-Control', res.req.keep ? 'public, max-age=31536000, immutable' : 'no-cache')
}));
// Pictures and fonts rarely change, so they are kept for a week.
app.use(express.static(path.join(__dirname, 'public'), {
  setHeaders: (res, file) => {
    if (production) res.set('Cache-Control', /\.(css|js)$/.test(file) ? 'no-cache' : 'public, max-age=604800');
  }
}));
app.get('/prepare.json', (req, res) => res.type('application/speculationrules+json').send(JSON.stringify(prepare)));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  store: new MySqlStore(),
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: production, maxAge: 7 * 24 * 60 * 60 * 1000 }
}));
app.use(sameSite, loadUser);

app.use('/api', require('./routes/api'));
app.use('/', require('./routes/pages'));

app.use((req, res, next) => next(new AppError(404, 'The link may be old, or the address may have a typo.')));

// Every error ends here. Express 5 also sends errors from async code.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const message = status >= 500 || !(err instanceof AppError) ? 'Something went wrong. Please try again.' : err.message;
  if (req.originalUrl.startsWith('/api')) return res.status(status).json({ error: message, fields: err.fields });
  const file = [403, 404].includes(status) ? status : 'error';
  return sendPage(res.status(status), file);
});

const PORT = process.env.PORT || 3000;
const stop = (message) => { console.error(`\n${message}\n`); process.exit(1); };

if (!process.env.SESSION_SECRET) stop('SESSION_SECRET is missing. Copy .env.example to .env and fill it in.');
// Online, the database can take a moment longer to start than the website.
async function setupWithRetry(tries = production ? 10 : 1) {
  try {
    await setup();
  } catch (err) {
    if (tries <= 1 || !['ECONNREFUSED', 'ENOTFOUND', 'ETIMEDOUT', 'EAI_AGAIN'].includes(err.code)) throw err;
    console.log('Waiting for the database...');
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await setupWithRetry(tries - 1);
  }
}

setupWithRetry()
  .then(() => app.listen(PORT, (err) => {
    if (err) stop(err.code === 'EADDRINUSE' ? `Port ${PORT} is already in use. Close the other BloodLink window first.` : err.message);
    console.log(`BloodLink is running at http://localhost:${PORT}`);
  }))
  .catch((err) => stop(explain(err)));
