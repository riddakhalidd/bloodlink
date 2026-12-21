// Sends the HTML file for each address. The page's own JavaScript then asks /api for its data.
const path = require('path');
const router = require('express').Router();
const { allow } = require('../middleware/auth');
const { findRequest } = require('../controllers/data');
const AppError = require('../lib/errors');

const folder = path.join(__dirname, '../pages');
const page = (file) => (req, res) => res.set('Cache-Control', 'no-cache').sendFile(`${file}.html`, { root: folder });

// Open to everyone
router.get('/', page('home'));
router.get('/about', page('about'));
router.get('/can-i-donate', page('can-i-donate'));
router.get('/requests', page('requests'));
router.get('/donors', page('donors'));
router.get('/community', page('community'));

// Only for people who are not logged in
const guestOnly = (req, res, next) => (req.user ? res.redirect(req.user.role === 'admin' ? '/admin' : '/dashboard') : next());
router.get('/login', guestOnly, page('login'));
router.get('/forgot-password', guestOnly, page('forgot-password'));
router.get('/register', guestOnly, page('register'));
router.get('/register/donor', guestOnly, page('register-donor'));
router.get('/register/requester', guestOnly, page('register-requester'));
router.get('/register/hospital', guestOnly, page('register-hospital'));

// Need an account
router.get('/dashboard', allow('person', 'hospital'), page('dashboard'));
router.get('/profile', allow(), page('profile'));
router.get('/notifications', allow(), page('notifications'));
router.get('/admin', allow('admin'), page('admin'));
router.get('/requests/new', allow('person', 'hospital'), page('request-form'));
router.get('/requests/:id/edit', allow('person', 'hospital'), async (req, res) => {
  const request = await findRequest(req.params.id);
  if (request.user_id !== req.user.id) throw new AppError(403, 'Only the person who made this request can edit it.');
  if (request.status !== 'open') return res.redirect(`/requests/${request.id}`);
  page('request-form')(req, res);
});
router.get('/requests/:id', async (req, res) => {
  await findRequest(req.params.id); // answers "not found" when it does not exist
  page('request')(req, res);
});

// Links from the first version keep working.
const OLD = {
  'page1.html': '/', 'aboutpage.html': '/about', 'dashboard.html': '/dashboard', 'login.html': '/login', 'reqlogin.html': '/login',
  reqlogin: '/login', 'donorreg.html': '/register/donor', 'requester-registration.html': '/register/requester', reqreg: '/register/requester',
  'hospital.html': '/register/hospital', hospital: '/register/hospital', 'request.html': '/requests/new', request: '/requests/new',
  'reqdash.html': '/requests', 'donate.html': '/dashboard', donate: '/dashboard', 'donationhistory.html': '/community',
  donations: '/community', 'donorsearch.html': '/donors', 'hospital/dashboard': '/dashboard'
};
for (const [from, to] of Object.entries(OLD)) router.get(`/${from}`, (req, res) => res.redirect(to));

module.exports = router;
