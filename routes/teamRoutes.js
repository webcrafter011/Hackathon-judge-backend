// routes/teamRoutes.js
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const teamCtrl = require('../controllers/teamController');
const auth = require('../middlewares/auth');

// Create team (participant creates team for a hackathon)
router.post('/teams', auth.requireAuth, [
    body('hackathonId').isMongoId().withMessage('Invalid hackathon ID'),
    body('name').isLength({ min: 2, max: 50 }).withMessage('Team name must be 2-50 characters')
], teamCtrl.create);

// Get team by ID
router.get('/teams/:id', auth.optionalAuth, teamCtrl.get);

// Update team (leader or admin)
router.put('/teams/:id', auth.requireAuth, teamCtrl.update);

// Request to join a team
router.post('/teams/:id/request-join', auth.requireAuth, [
    body('message').optional().isLength({ max: 500 }).withMessage('Message must be under 500 characters')
], teamCtrl.requestToJoin);

// Get join requests for a team (leader only)
router.get('/teams/:id/requests', auth.requireAuth, teamCtrl.getJoinRequests);

// Approve join request (leader only)
router.post('/teams/:id/requests/:requestId/approve', auth.requireAuth, teamCtrl.approveRequest);

// Reject join request (leader only)
router.post('/teams/:id/requests/:requestId/reject', auth.requireAuth, teamCtrl.rejectRequest);

// Cancel own join request
router.delete('/join-requests/:requestId', auth.requireAuth, teamCtrl.cancelRequest);

// Get my join requests
router.get('/me/join-requests', auth.requireAuth, teamCtrl.myJoinRequests);

// Leave a team
router.post('/teams/:id/leave', auth.requireAuth, teamCtrl.leave);

// Remove a member (leader or admin)
router.delete('/teams/:id/members/:userId', auth.requireAuth, teamCtrl.removeMember);

// Transfer leadership
router.patch('/teams/:id/leader', auth.requireAuth, [
    body('newLeaderId').isMongoId().withMessage('Invalid user ID')
], teamCtrl.transferLeadership);

// Delete team (leader or admin)
router.delete('/teams/:id', auth.requireAuth, teamCtrl.delete);

// Get my teams
router.get('/me/teams', auth.requireAuth, teamCtrl.myTeams);

// List teams for a hackathon
router.get('/hackathons/:hackathonId/teams', auth.optionalAuth, teamCtrl.listByHackathon);

module.exports = router;
