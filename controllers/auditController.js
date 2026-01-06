// controllers/auditController.js
const { validationResult } = require('express-validator');
const AuditLog = require('../models/AuditLog');
const { ACTION_CATEGORIES } = require('../services/auditService');

// Get audit logs (admin only)
exports.list = async (req, res) => {
    try {
        const {
            page = 1,
            limit = 50,
            category,
            action,
            actorId,
            entityType,
            entityId,
            status,
            startDate,
            endDate
        } = req.query;

        const filter = {};

        if (category) filter.category = category;
        if (action) filter.action = action;
        if (actorId) filter.actorId = actorId;
        if (entityType) filter.entityType = entityType;
        if (entityId) filter.entityId = entityId;
        if (status) filter.status = status;

        // Date range filter
        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) filter.createdAt.$gte = new Date(startDate);
            if (endDate) filter.createdAt.$lte = new Date(endDate);
        }

        const logs = await AuditLog.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit))
            .populate('actorId', 'name email');

        const total = await AuditLog.countDocuments(filter);

        res.json({
            logs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get audit logs for a specific entity
exports.getByEntity = async (req, res) => {
    try {
        const { entityType, entityId } = req.params;
        const { page = 1, limit = 50 } = req.query;

        const logs = await AuditLog.find({ entityType, entityId })
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit))
            .populate('actorId', 'name email');

        const total = await AuditLog.countDocuments({ entityType, entityId });

        res.json({
            logs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get audit logs for a specific user's actions
exports.getByActor = async (req, res) => {
    try {
        const { actorId } = req.params;
        const { page = 1, limit = 50 } = req.query;

        const logs = await AuditLog.find({ actorId })
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));

        const total = await AuditLog.countDocuments({ actorId });

        res.json({
            logs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get my audit logs (own actions)
exports.myLogs = async (req, res) => {
    try {
        const { page = 1, limit = 50, category } = req.query;

        const filter = { actorId: req.user._id };
        if (category) filter.category = category;

        const logs = await AuditLog.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));

        const total = await AuditLog.countDocuments(filter);

        res.json({
            logs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get audit statistics
exports.stats = async (req, res) => {
    try {
        const { days = 7 } = req.query;
        const startDate = new Date();
        startDate.setDate(startDate.getDate() - parseInt(days));

        // Actions by category
        const byCategory = await AuditLog.aggregate([
            { $match: { createdAt: { $gte: startDate } } },
            { $group: { _id: '$category', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]);

        // Actions by status
        const byStatus = await AuditLog.aggregate([
            { $match: { createdAt: { $gte: startDate } } },
            { $group: { _id: '$status', count: { $sum: 1 } } }
        ]);

        // Actions by day
        const byDay = await AuditLog.aggregate([
            { $match: { createdAt: { $gte: startDate } } },
            {
                $group: {
                    _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
                    count: { $sum: 1 }
                }
            },
            { $sort: { _id: 1 } }
        ]);

        // Top actions
        const topActions = await AuditLog.aggregate([
            { $match: { createdAt: { $gte: startDate } } },
            { $group: { _id: '$action', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 10 }
        ]);

        // Most active users
        const topUsers = await AuditLog.aggregate([
            { $match: { createdAt: { $gte: startDate }, actorId: { $ne: null } } },
            { $group: { _id: '$actorId', email: { $first: '$actorEmail' }, count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 10 }
        ]);

        // Failed actions
        const failedActions = await AuditLog.aggregate([
            { $match: { createdAt: { $gte: startDate }, status: 'failure' } },
            { $group: { _id: '$action', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 10 }
        ]);

        const totalLogs = await AuditLog.countDocuments({ createdAt: { $gte: startDate } });

        res.json({
            period: { days: parseInt(days), startDate, endDate: new Date() },
            totalLogs,
            byCategory,
            byStatus,
            byDay,
            topActions,
            topUsers,
            failedActions
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get single audit log
exports.get = async (req, res) => {
    try {
        const { id } = req.params;

        const log = await AuditLog.findById(id).populate('actorId', 'name email');
        if (!log) {
            return res.status(404).json({ message: 'Audit log not found' });
        }

        res.json({ log });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Search audit logs
exports.search = async (req, res) => {
    try {
        const { q, page = 1, limit = 50 } = req.query;

        if (!q) {
            return res.status(400).json({ message: 'Search query is required' });
        }

        const searchRegex = new RegExp(q, 'i');

        const filter = {
            $or: [
                { action: searchRegex },
                { description: searchRegex },
                { actorEmail: searchRegex },
                { entityName: searchRegex },
                { errorMessage: searchRegex }
            ]
        };

        const logs = await AuditLog.find(filter)
            .sort({ createdAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit))
            .populate('actorId', 'name email');

        const total = await AuditLog.countDocuments(filter);

        res.json({
            logs,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Export audit logs (admin only)
exports.export = async (req, res) => {
    try {
        const { format = 'json', startDate, endDate, category, limit = 10000 } = req.query;

        const filter = {};
        if (category) filter.category = category;
        if (startDate || endDate) {
            filter.createdAt = {};
            if (startDate) filter.createdAt.$gte = new Date(startDate);
            if (endDate) filter.createdAt.$lte = new Date(endDate);
        }

        const logs = await AuditLog.find(filter)
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .lean();

        if (format === 'csv') {
            // Simple CSV export
            const headers = ['Date', 'Actor', 'Action', 'Category', 'Entity', 'Status', 'Description'];
            const rows = logs.map(log => [
                new Date(log.createdAt).toISOString(),
                log.actorEmail || 'System',
                log.action,
                log.category,
                log.entityType ? `${log.entityType}:${log.entityId}` : '',
                log.status,
                (log.description || '').replace(/,/g, ';')
            ]);

            const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');

            res.setHeader('Content-Type', 'text/csv');
            res.setHeader('Content-Disposition', `attachment; filename=audit-logs-${Date.now()}.csv`);
            return res.send(csv);
        }

        // JSON export
        res.setHeader('Content-Type', 'application/json');
        res.setHeader('Content-Disposition', `attachment; filename=audit-logs-${Date.now()}.json`);
        res.json({ logs, exportedAt: new Date(), count: logs.length });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
