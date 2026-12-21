const router = require('express').Router();
const { allow } = require('../middleware/auth');
const account = require('../controllers/account');
const requests = require('../controllers/requests');
const notifications = require('../controllers/notifications');
const admin = require('../controllers/admin');
const data = require('../controllers/data');

// Data anyone can see
router.get('/me', data.me);
router.get('/home', data.home);
router.get('/requests', data.requests);
router.get('/requests/:id', data.request);
router.get('/donors', data.donors);
router.get('/community', data.community);

// Accounts
router.post('/register/donor', account.registerDonor);
router.post('/register/requester', account.registerRequester);
router.post('/register/hospital', account.registerHospital);
router.post('/login', account.login);
router.post('/logout', account.logout);
router.post('/password-reset', account.requestReset);

// Everything below needs an account
router.use(allow());
router.get('/dashboard', allow('person', 'hospital'), data.dashboard);
router.get('/profile', data.profile);
router.put('/profile', account.updateProfile);
router.delete('/profile', account.deleteAccount);
router.put('/profile/donor', allow('person'), account.saveDonor);
router.put('/profile/availability', allow('person'), account.setAvailability);
router.put('/profile/password', account.changePassword);

router.get('/notifications', notifications.list);
router.get('/notifications/count', notifications.count);
router.post('/notifications/read', notifications.read);

// Requests
const canRequest = allow('person', 'hospital');
router.post('/requests', canRequest, requests.create);
router.put('/requests/:id', canRequest, requests.update);
router.post('/requests/:id/cancel', canRequest, requests.cancel);
router.post('/requests/:id/invite', canRequest, requests.invite);
router.post('/requests/:id/offer', allow('person'), requests.offer);

// Offers and invitations
router.post('/matches/:id/withdraw', requests.withdraw);
router.post('/matches/:id/decline', requests.decline);
router.post('/matches/:id/release', requests.release);
router.post('/matches/:id/confirm', requests.confirm);

// Admin
router.use('/admin', allow('admin'));
router.get('/admin/users', data.adminUsers);
router.put('/admin/users/:id/verified', admin.verify);
router.put('/admin/users/:id/active', admin.setActive);
router.post('/admin/users/:id/password', admin.resetPassword);
router.post('/admin/requests/:id/close', admin.removeRequest);

module.exports = router;
