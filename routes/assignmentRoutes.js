// routes/assignmentRoutes.js
const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { requireAuth, requireRole } = require('../middlewares/auth');
const assignmentController = require('../controllers/assignmentController');

// All routes require authentication
router.use(requireAuth);

// Assign a judge to hackathon
router.post(
    '/hackathons/:hackathonId/assignments',
    requireRole('admin', 'organizer'),
    [
        body('judgeId')
            .isMongoId()
            .withMessage('Valid judge ID is required'),
        body('teamIds')
            .optional()
            .isArray()
            .withMessage('Team IDs must be an array'),
        body('teamIds.*')
            .optional()
            .isMongoId()
            .withMessage('Each team ID must be valid'),
        body('role')
            .optional()
            .isIn(['primary', 'secondary'])
            .withMessage('Role must be primary or secondary')
    ],
    assignmentController.assignJudge
);

// Bulk assign judges
router.post(
    '/hackathons/:hackathonId/assignments/bulk',
    requireRole('admin', 'organizer'),
    [
        body('assignments')
            .isArray({ min: 1 })
            .withMessage('Assignments array is required'),
        body('assignments.*.judgeId')
            .isMongoId()
            .withMessage('Each assignment must have a valid judge ID')
    ],
    assignmentController.bulkAssign
);

// Auto-assign judges evenly
router.post(
    '/hackathons/:hackathonId/assignments/auto',
    requireRole('admin', 'organizer'),
    [
        body('judgesPerTeam')
            .optional()
            .isInt({ min: 1, max: 10 })
            .withMessage('Judges per team must be between 1 and 10')
    ],
    assignmentController.autoAssign
);

// Get all assignments for a hackathon
router.get(
    '/hackathons/:hackathonId/assignments',
    requireRole('admin', 'organizer'),
    assignmentController.listByHackathon
);

// Get my assignment for a hackathon (judge view)
router.get(
    '/hackathons/:hackathonId/assignments/mine',
    requireRole('admin', 'judge'),
    assignmentController.myAssignment
);

// Get workload summary
router.get(
    '/hackathons/:hackathonId/assignments/workload',
    requireRole('admin', 'organizer'),
    assignmentController.workloadSummary
);

// Update teams for a judge
router.patch(
    '/hackathons/:hackathonId/assignments/:judgeId/teams',
    requireRole('admin', 'organizer'),
    [
        body('teamIds')
            .isArray()
            .withMessage('Team IDs array is required'),
        body('teamIds.*')
            .isMongoId()
            .withMessage('Each team ID must be valid'),
        body('action')
            .optional()
            .isIn(['add', 'remove', 'set'])
            .withMessage('Action must be add, remove, or set')
    ],
    assignmentController.updateTeams
);

// Remove judge assignment
router.delete(
    '/hackathons/:hackathonId/assignments/:judgeId',
    requireRole('admin', 'organizer'),
    assignmentController.removeAssignment
);

module.exports = router;
