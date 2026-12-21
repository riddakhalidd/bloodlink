// Sends the HTML pages. Links to our CSS and JS get a version in the address (/v/3f2a.../js/api.js).
// The version changes whenever that code changes, so nobody gets a new page with old code.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { ownProfile } = require('./present');

const root = path.join(__dirname, '..');
const hash = createHash('sha256');
for (const folder of ['public/css', 'public/js']) {
  for (const name of fs.readdirSync(path.join(root, folder), { recursive: true }).sort()) {
    const file = path.join(root, folder, name);
    if (fs.statSync(file).isFile()) hash.update(name).update(fs.readFileSync(file));
  }
}
const version = hash.digest('hex').slice(0, 10);

// Chrome and Edge get these pages ready in the background, so a click opens them at once.
// The menu pages are prepared straight away, other links when the mouse rests on them.
// Alerts are left out, because opening that page marks them as read. Other browsers ignore all of this.
const prepare = {
  prerender: [
    { urls: ['/requests', '/donors', '/community', '/can-i-donate', '/about'], eagerness: 'immediate' },
    { where: { and: [{ href_matches: '/*' }, { not: { href_matches: '/notifications' } }] }, eagerness: 'moderate' }
  ]
};

// The page also carries the visitor's own details, so the menu needs no extra trip to the server.
const visitor = (user) => `<script type="application/json" id="visitor">${JSON.stringify({ user: ownProfile(user) }).replace(/</g, '\\u003c')}</script>`;

async function sendPage(res, name) {
  const page = await fs.promises.readFile(path.join(root, 'pages', `${name}.html`), 'utf8');
  const { user } = res.req;
  res.set({ 'Cache-Control': 'private, no-cache', 'Speculation-Rules': '"/prepare.json"' }).type('html').send(page
    .replace(/(href|src)="\/(css|js)\//g, `$1="/v/${version}/$2/`)
    .replace('</head>', () => (user === undefined ? '</head>' : `${visitor(user)}\n  </head>`)));
}

module.exports = { sendPage, version, prepare };
