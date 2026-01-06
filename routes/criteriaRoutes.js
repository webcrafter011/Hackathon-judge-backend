// routes/criteriaRoutes.js
const express = require('express');
const router = express.Router({ mergeParams: true }); // Access hackathonId from parent route
const { body } = require('express-validator');
const { requireAuth, requireRole } = require('../middlewares/auth');
const criteriaController = require('../controllers/criteriaController');

// All routes require authentication
router.use(requireAuth);

// Create or update criteria for a hackathon
router.post(
    '/',
    requireRole('admin', 'organizer'),
    [
        body('items')
            .isArray({ min: 1 })
            .withMessage('At least one criteria item is required'),
        body('items.*.key')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Each criteria must have a key')
            .matches(/^[a-z0-9_]+$/)
            .withMessage('Key must be lowercase alphanumeric with underscores'),
        body('items.*.label')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Each criteria must have a label'),
        body('items.*.maxScore')
            .isInt({ min: 1, max: 100 })
            .withMessage('Max score must be between 1 and 100'),
        body('items.*.weight')
            .optional()
            .isFloat({ min: 0.1, max: 10 })
            .withMessage('Weight must be between 0.1 and 10'),
        body('items.*.description')
            .optional()
            .isString()
            .trim()
    ],
    criteriaController.createOrUpdate
);

// Get criteria for a hackathon
router.get('/', criteriaController.get);

// Delete criteria for a hackathon
router.delete('/', requireRole('admin', 'organizer'), criteriaController.delete);

module.exports = router;
