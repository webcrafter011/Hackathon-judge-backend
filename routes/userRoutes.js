// routes/userRoutes.js
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const userCtrl = require('../controllers/userController');
const auth = require('../middlewares/auth');

// Auth
router.post('/auth/register', [
    body('name').isLength({ min: 2 }),
    body('email').isEmail(),
    body('password').isLength({ min: 6 })
], userCtrl.register);

router.post('/auth/login', [
    body('email').isEmail(),
    body('password').exists()
], userCtrl.login);

router.post('/auth/logout', auth.requireAuth, userCtrl.logout);

router.post('/auth/password/forgot', [body('email').isEmail()], userCtrl.forgotPassword);
router.post('/auth/password/reset', [
    body('token').exists(),
    body('password').isLength({ min: 6 })
], userCtrl.resetPassword);

// Invites and generation
router.post('/users/invite', auth.requireAuth, auth.requireRole('admin', 'organizer'), [
    body('email').isEmail(),
    body('role').isIn(['judge', 'organizer', 'participant'])
], userCtrl.inviteUser);

router.post('/users/invite/accept', [
    body('token').exists(),
    body('name').isLength({ min: 2 }),
    body('password').isLength({ min: 6 })
], userCtrl.acceptInvite);

// Bulk create (CSV/JSON) and seed
router.post('/users/bulk', auth.requireAuth, auth.requireRole('admin'), userCtrl.bulkCreate);
router.post('/users/seed', auth.requireAuth, auth.requireRole('admin'), userCtrl.seed);

// CRUD
router.get('/users', auth.requireAuth, auth.requireRole('admin', 'organizer'), userCtrl.listUsers);
router.get('/users/:id', auth.optionalAuth, userCtrl.getUser);
router.put('/users/:id', auth.requireAuth, userCtrl.updateUser);
router.patch('/users/:id/role', auth.requireAuth, auth.requireRole('admin'), userCtrl.changeRole);
router.patch('/users/:id/deactivate', auth.requireAuth, auth.requireRole('admin'), userCtrl.toggleActive);
router.delete('/users/:id', auth.requireAuth, auth.requireRole('admin'), userCtrl.deleteUser);

module.exports = router;
