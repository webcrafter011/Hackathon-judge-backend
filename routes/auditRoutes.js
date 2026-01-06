// routes/auditRoutes.js
const express = require('express');
const router = express.Router();
const { requireAuth, requireRole } = require('../middlewares/auth');
const auditController = require('../controllers/auditController');

// All routes require authentication
router.use(requireAuth);

// Get my audit logs (any authenticated user)
router.get('/my', auditController.myLogs);

// Below routes are admin-only
router.use(requireRole('admin'));

// Get audit statistics
router.get('/stats', auditController.stats);

// Search audit logs
router.get('/search', auditController.search);

// Export audit logs
router.get('/export', auditController.export);

// Get all audit logs with filters
router.get('/', auditController.list);

// Get logs for specific entity
router.get('/entity/:entityType/:entityId', auditController.getByEntity);

// Get logs for specific actor
router.get('/actor/:actorId', auditController.getByActor);

// Get single audit log
router.get('/:id', auditController.get);

module.exports = router;
