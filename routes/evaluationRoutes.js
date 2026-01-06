// routes/evaluationRoutes.js
const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { requireAuth, requireRole, optionalAuth } = require('../middlewares/auth');
const evaluationController = require('../controllers/evaluationController');

// Create or update evaluation
router.post(
    '/',
    requireAuth,
    requireRole('admin', 'judge'),
    [
        body('submissionId')
            .isMongoId()
            .withMessage('Valid submission ID is required'),
        body('scores')
            .isArray({ min: 1 })
            .withMessage('At least one score is required'),
        body('scores.*.key')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Each score must have a criteria key'),
        body('scores.*.score')
            .isFloat({ min: 0 })
            .withMessage('Score must be a non-negative number'),
        body('scores.*.comment')
            .optional()
            .isString()
            .trim(),
        body('status')
            .optional()
            .isIn(['draft', 'submitted'])
            .withMessage('Status must be draft or submitted')
    ],
    evaluationController.createOrUpdate
);

// Get my evaluation for a submission
router.get(
    '/submission/:submissionId/mine',
    requireAuth,
    requireRole('admin', 'judge'),
    evaluationController.myEvaluation
);

// Get all evaluations for a submission (organizer/admin only)
router.get(
    '/submission/:submissionId',
    requireAuth,
    requireRole('admin', 'organizer'),
    evaluationController.listBySubmission
);

// Get my evaluations for a hackathon (judge dashboard)
router.get(
    '/hackathon/:hackathonId/mine',
    requireAuth,
    requireRole('admin', 'judge'),
    evaluationController.myEvaluations
);

// Get assigned submissions for judging
router.get(
    '/hackathon/:hackathonId/assigned',
    requireAuth,
    requireRole('admin', 'judge'),
    evaluationController.getAssignedSubmissions
);

// Get leaderboard for a hackathon
router.get(
    '/hackathon/:hackathonId/leaderboard',
    optionalAuth,
    evaluationController.leaderboard
);

// Get single evaluation
router.get(
    '/:id',
    requireAuth,
    evaluationController.get
);

// Submit evaluation (finalize)
router.patch(
    '/:id/submit',
    requireAuth,
    requireRole('admin', 'judge'),
    evaluationController.submit
);

// Lock evaluation (organizer/admin)
router.patch(
    '/:id/lock',
    requireAuth,
    requireRole('admin', 'organizer'),
    evaluationController.lock
);

// Delete evaluation
router.delete(
    '/:id',
    requireAuth,
    requireRole('admin', 'judge'),
    evaluationController.delete
);

module.exports = router;
