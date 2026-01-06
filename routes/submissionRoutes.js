// routes/submissionRoutes.js
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const submissionCtrl = require('../controllers/submissionController');
const auth = require('../middlewares/auth');

// Create or update submission
router.post('/submissions', auth.requireAuth, [
    body('teamId').isMongoId().withMessage('Invalid team ID'),
    body('title').optional().isLength({ min: 2, max: 100 }).withMessage('Title must be 2-100 characters'),
    body('repoUrl').optional().isURL().withMessage('Invalid repository URL'),
    body('demoUrl').optional().isURL().withMessage('Invalid demo URL')
], submissionCtrl.createOrUpdate);

// Get submission by ID
router.get('/submissions/:id', auth.requireAuth, submissionCtrl.get);

// Get submission by team ID
router.get('/teams/:teamId/submission', auth.requireAuth, submissionCtrl.getByTeam);

// List submissions for a hackathon (organizer/admin/judge only)
router.get('/hackathons/:hackathonId/submissions', auth.requireAuth, submissionCtrl.listByHackathon);

// Get my submission for a hackathon
router.get('/hackathons/:hackathonId/my-submission', auth.requireAuth, submissionCtrl.mySubmission);

// Mark submission as final
router.patch('/submissions/:id/final', auth.requireAuth, submissionCtrl.markFinal);

// Add asset to submission
router.post('/submissions/:id/assets', auth.requireAuth, [
    body('assetId').isMongoId().withMessage('Invalid asset ID')
], submissionCtrl.addAsset);

// Remove asset from submission
router.delete('/submissions/:id/assets/:assetId', auth.requireAuth, submissionCtrl.removeAsset);

// Delete submission
router.delete('/submissions/:id', auth.requireAuth, submissionCtrl.delete);

module.exports = router;
