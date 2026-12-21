// Sends the HTML pages. Links to our CSS and JS get a version in the address (/v/3f2a.../js/api.js).
// The version changes whenever that code changes, so nobody gets a new page with old code.
const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const hash = createHash('sha256');
for (const folder of ['public/css', 'public/js']) {
  for (const name of fs.readdirSync(path.join(root, folder), { recursive: true }).sort()) {
    const file = path.join(root, folder, name);
    if (fs.statSync(file).isFile()) hash.update(name).update(fs.readFileSync(file));
  }
}
const version = hash.digest('hex').slice(0, 10);

async function sendPage(res, name) {
  const page = await fs.promises.readFile(path.join(root, 'pages', `${name}.html`), 'utf8');
  res.set('Cache-Control', 'no-cache').type('html').send(page.replace(/(href|src)="\/(css|js)\//g, `$1="/v/${version}/$2/`));
}

module.exports = { sendPage, version };
