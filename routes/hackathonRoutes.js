// routes/hackathonRoutes.js
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const hackathonCtrl = require('../controllers/hackathonController');
const auth = require('../middlewares/auth');

// Public routes (with optional auth for visibility filtering)
router.get('/hackathons', auth.optionalAuth, hackathonCtrl.list);
router.get('/hackathons/:id', auth.optionalAuth, hackathonCtrl.get);

// Protected routes - require authentication
router.post('/hackathons', auth.requireAuth, auth.requireRole('admin', 'organizer'), [
    body('title').isLength({ min: 3 }).withMessage('Title must be at least 3 characters'),
    body('startAt').isISO8601().withMessage('Invalid start date'),
    body('endAt').isISO8601().withMessage('Invalid end date')
], hackathonCtrl.create);

router.put('/hackathons/:id', auth.requireAuth, auth.requireRole('admin', 'organizer'), hackathonCtrl.update);

router.patch('/hackathons/:id/status', auth.requireAuth, auth.requireRole('admin', 'organizer'), [
    body('status').isIn(['draft', 'open', 'running', 'closed', 'archived']).withMessage('Invalid status')
], hackathonCtrl.changeStatus);

router.patch('/hackathons/:id/judges', auth.requireAuth, auth.requireRole('admin', 'organizer'), [
    body('judgeIds').isArray().withMessage('judgeIds must be an array')
], hackathonCtrl.assignJudges);

router.get('/hackathons/:id/teams', auth.requireAuth, hackathonCtrl.getTeams);

router.delete('/hackathons/:id', auth.requireAuth, auth.requireRole('admin', 'organizer'), hackathonCtrl.delete);

// User-specific hackathon lists
router.get('/me/hackathons', auth.requireAuth, auth.requireRole('admin', 'organizer'), hackathonCtrl.myHackathons);
router.get('/me/judging', auth.requireAuth, auth.requireRole('judge'), hackathonCtrl.assignedHackathons);

module.exports = router;
