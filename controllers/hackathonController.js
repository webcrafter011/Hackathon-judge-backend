// controllers/hackathonController.js
const { validationResult } = require('express-validator');
const Hackathon = require('../models/Hackathon');
const Team = require('../models/Team');
const audit = require('../services/auditService');

// Helper to generate slug from title
const generateSlug = (title) => {
    return title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
};

// Create a new hackathon
exports.create = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { title, description, startAt, endAt, visibility, rules, prizes, tags, teamConstraints, scoringConfig } = req.body;

        // Generate slug from title
        let slug = generateSlug(title);
        
        // Ensure unique slug
        const existing = await Hackathon.findOne({ slug });
        if (existing) {
            slug = `${slug}-${Date.now()}`;
        }

        const hackathon = await Hackathon.create({
            title,
            slug,
            description,
            startAt,
            endAt,
            visibility: visibility || 'private',
            organizerId: req.user._id,
            contactEmail: req.user.email,
            rules,
            prizes,
            tags,
            teamConstraints,
            scoringConfig,
            status: 'draft'
        });

        // Audit log
        audit.log({
            action: audit.ACTIONS.HACKATHON_CREATED,
            actor: req.user,
            entityType: 'Hackathon',
            entityId: hackathon._id,
            entityName: hackathon.title,
            description: `Hackathon created: ${hackathon.title}`,
            request: req
        });

        res.status(201).json({ hackathon });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List hackathons with filtering
exports.list = async (req, res) => {
    try {
        const { page = 1, status, visibility, q, tag } = req.query;
        const pageSize = 20;
        const filter = {};

        // Public users can only see public hackathons
        if (!req.user || req.user.role === 'participant') {
            filter.visibility = 'public';
            filter.status = { $in: ['open', 'running', 'closed'] };
        } else {
            // Admins and organizers can filter by status/visibility
            if (status) filter.status = status;
            if (visibility) filter.visibility = visibility;
        }

        // Search by title
        if (q) {
            filter.$or = [
                { title: new RegExp(q, 'i') },
                { description: new RegExp(q, 'i') }
            ];
        }

        // Filter by tag
        if (tag) {
            filter.tags = tag;
        }

        const hackathons = await Hackathon.find(filter)
            .populate('organizerId', 'name email')
            .populate('teamCount')
            .sort({ startAt: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize);

        const total = await Hackathon.countDocuments(filter);

        res.json({ hackathons, total, page: parseInt(page), pages: Math.ceil(total / pageSize) });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get single hackathon by ID or slug
exports.get = async (req, res) => {
    try {
        const { id } = req.params;
        
        // Try to find by ID first, then by slug
        let hackathon = await Hackathon.findById(id)
            .populate('organizerId', 'name email')
            .populate('judges', 'name email')
            .populate('teamCount');
        
        if (!hackathon) {
            hackathon = await Hackathon.findOne({ slug: id })
                .populate('organizerId', 'name email')
                .populate('judges', 'name email')
                .populate('teamCount');
        }

        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check visibility permissions
        if (hackathon.visibility === 'private') {
            if (!req.user) {
                return res.status(403).json({ message: 'Access denied' });
            }
            const isOrganizer = hackathon.organizerId._id.toString() === req.user._id.toString();
            const isAdmin = req.user.role === 'admin';
            const isJudge = hackathon.judges.some(j => j._id.toString() === req.user._id.toString());
            
            if (!isOrganizer && !isAdmin && !isJudge) {
                return res.status(403).json({ message: 'Access denied' });
            }
        }

        res.json({ hackathon });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Update hackathon
exports.update = async (req, res) => {
    try {
        const { id } = req.params;
        const hackathon = await Hackathon.findById(id);

        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Forbidden' });
        }

        const allowedFields = [
            'title', 'description', 'startAt', 'endAt', 'submissionDeadline',
            'visibility', 'rules', 'prizes', 'tags', 'contactEmail',
            'registration', 'teamConstraints', 'scoringConfig', 'bannerAssetId', 'assets'
        ];

        const updates = {};
        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        // Regenerate slug if title changed
        if (updates.title && updates.title !== hackathon.title) {
            let slug = generateSlug(updates.title);
            const existing = await Hackathon.findOne({ slug, _id: { $ne: id } });
            if (existing) {
                slug = `${slug}-${Date.now()}`;
            }
            updates.slug = slug;
        }

        const updated = await Hackathon.findByIdAndUpdate(id, updates, { new: true })
            .populate('organizerId', 'name email')
            .populate('judges', 'name email');

        res.json({ hackathon: updated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Change hackathon status
exports.changeStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        const validStatuses = ['draft', 'open', 'running', 'closed', 'archived'];
        if (!validStatuses.includes(status)) {
            return res.status(400).json({ message: 'Invalid status' });
        }

        const hackathon = await Hackathon.findById(id);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Forbidden' });
        }

        // Validate status transitions
        const validTransitions = {
            'draft': ['open', 'archived'],
            'open': ['running', 'closed', 'draft'],
            'running': ['closed'],
            'closed': ['archived', 'running'],
            'archived': []
        };

        if (!validTransitions[hackathon.status].includes(status)) {
            return res.status(400).json({ 
                message: `Cannot transition from ${hackathon.status} to ${status}` 
            });
        }

        const oldStatus = hackathon.status;
        hackathon.status = status;
        await hackathon.save();

        // Audit log
        audit.log({
            action: audit.ACTIONS.HACKATHON_STATUS_CHANGED,
            actor: req.user,
            entityType: 'Hackathon',
            entityId: hackathon._id,
            entityName: hackathon.title,
            description: `Status changed: ${oldStatus} -> ${status}`,
            payload: { changes: { status: { from: oldStatus, to: status } } },
            request: req
        });

        res.json({ hackathon });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Assign judges to hackathon
exports.assignJudges = async (req, res) => {
    try {
        const { id } = req.params;
        const { judgeIds } = req.body;

        if (!Array.isArray(judgeIds)) {
            return res.status(400).json({ message: 'judgeIds must be an array' });
        }

        const hackathon = await Hackathon.findById(id);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Forbidden' });
        }

        hackathon.judges = judgeIds;
        await hackathon.save();

        const updated = await Hackathon.findById(id).populate('judges', 'name email');
        res.json({ hackathon: updated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get teams for a hackathon
exports.getTeams = async (req, res) => {
    try {
        const { id } = req.params;
        const { page = 1 } = req.query;
        const pageSize = 20;

        const hackathon = await Hackathon.findById(id);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        const teams = await Team.find({ hackathonId: id })
            .populate('members.userId', 'name email')
            .skip((page - 1) * pageSize)
            .limit(pageSize);

        const total = await Team.countDocuments({ hackathonId: id });

        res.json({ teams, total, page: parseInt(page), pages: Math.ceil(total / pageSize) });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Delete hackathon (soft delete by archiving)
exports.delete = async (req, res) => {
    try {
        const { id } = req.params;
        const hackathon = await Hackathon.findById(id);

        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Only admin can delete
        if (req.user.role !== 'admin' && (req.user.role !== 'organizer' || hackathon.organizerId.toString() !== req.user._id.toString())) {
            return res.status(403).json({ message: 'Only admin or hackathon organizer can delete hackathon.' });
        }

        // Soft delete by archiving
        hackathon.status = 'archived';
        hackathon.visibility = 'private';
        await hackathon.save();

        res.json({ message: 'Hackathon archived' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get hackathons organized by current user
exports.myHackathons = async (req, res) => {
    try {
        const hackathons = await Hackathon.find({ organizerId: req.user._id })
            .populate('teamCount')
            .sort({ createdAt: -1 });

        res.json({ hackathons });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get hackathons where user is a judge
exports.assignedHackathons = async (req, res) => {
    try {
        const hackathons = await Hackathon.find({ judges: req.user._id })
            .populate('organizerId', 'name email')
            .populate('teamCount')
            .sort({ startAt: -1 });

        res.json({ hackathons });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
