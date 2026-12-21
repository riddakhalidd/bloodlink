const bcrypt = require('bcryptjs');

const hash = (password) => bcrypt.hash(password, 10);
// Compared when the account does not exist, so both cases take the same time.
const DUMMY = bcrypt.hashSync('no such account', 10);
const matches = (password, stored) => bcrypt.compare(String(password ?? ''), stored || DUMMY);

module.exports = { hash, matches };
