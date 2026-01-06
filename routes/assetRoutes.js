// routes/assetRoutes.js
const express = require('express');
const router = express.Router();
const { body } = require('express-validator');
const { requireAuth, requireRole } = require('../middlewares/auth');
const assetController = require('../controllers/assetController');
const { imageUploader, documentUploader, generalUploader } = require('../config/storage');

// All routes require authentication
router.use(requireAuth);

// General file upload (single)
router.post(
    '/upload',
    generalUploader.single('file'),
    [
        body('purpose')
            .optional()
            .isString()
            .trim(),
        body('entityType')
            .optional()
            .isIn(['Hackathon', 'Submission', 'Team', 'User'])
            .withMessage('Invalid entity type'),
        body('entityId')
            .optional()
            .isMongoId()
            .withMessage('Invalid entity ID')
    ],
    assetController.upload
);

// General file upload (multiple)
router.post(
    '/upload/multiple',
    generalUploader.array('files', 10),
    [
        body('purpose')
            .optional()
            .isString()
            .trim(),
        body('entityType')
            .optional()
            .isIn(['Hackathon', 'Submission', 'Team', 'User'])
            .withMessage('Invalid entity type'),
        body('entityId')
            .optional()
            .isMongoId()
            .withMessage('Invalid entity ID')
    ],
    assetController.uploadMultiple
);

// Upload hackathon banner
router.post(
    '/hackathons/:hackathonId/banner',
    requireRole('admin', 'organizer'),
    imageUploader.single('banner'),
    assetController.uploadHackathonBanner
);

// Upload submission assets
router.post(
    '/submissions/:submissionId/assets',
    generalUploader.array('files', 10),
    assetController.uploadSubmissionAssets
);

// Upload user avatar
router.post(
    '/avatar',
    imageUploader.single('avatar'),
    assetController.uploadAvatar
);

// Get SAS URL for direct Azure Blob upload
router.post(
    '/presigned-url',
    [
        body('filename')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Filename is required'),
        body('contentType')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Content type is required'),
        body('purpose')
            .optional()
            .isString()
            .trim()
    ],
    assetController.getPresignedUrl
);

// Confirm direct Azure upload
router.post(
    '/confirm-upload',
    [
        body('blobName')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Blob name is required'),
        body('filename')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('Filename is required'),
        body('mimeType')
            .isString()
            .trim()
            .notEmpty()
            .withMessage('MIME type is required'),
        body('sizeBytes')
            .isInt({ min: 0 })
            .withMessage('File size is required')
    ],
    assetController.confirmUpload
);

// List my assets
router.get('/my', assetController.myAssets);

// List assets by entity
router.get('/entity/:entityType/:entityId', assetController.listByEntity);

// Get single asset
router.get('/:id', assetController.get);

// Download asset
router.get('/:id/download', assetController.download);

// Delete asset
router.delete('/:id', assetController.delete);

module.exports = router;
