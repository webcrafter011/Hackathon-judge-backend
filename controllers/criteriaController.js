// controllers/criteriaController.js
const { validationResult } = require('express-validator');
const Criteria = require('../models/Criteria');
const Hackathon = require('../models/Hackathon');

// Create or update criteria for a hackathon (one criteria doc per hackathon)
exports.createOrUpdate = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const hackathonId = req.params.hackathonId;
        const { items } = req.body;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can manage criteria' });
        }

        // Validate items
        if (!Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ message: 'At least one criteria item is required' });
        }

        for (const item of items) {
            if (!item.key || !item.label) {
                return res.status(400).json({ message: 'Each criteria item must have key and label' });
            }
            if (item.maxScore && (item.maxScore < 1 || item.maxScore > 100)) {
                return res.status(400).json({ message: 'maxScore must be between 1 and 100' });
            }
        }

        // Check for existing criteria
        let criteria = await Criteria.findOne({ hackathonId });

        if (criteria) {
            criteria.items = items;
            await criteria.save();
        } else {
            criteria = await Criteria.create({
                hackathonId,
                items,
                createdBy: req.user._id
            });
        }

        res.status(criteria.isNew ? 201 : 200).json({ criteria });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get criteria for a hackathon
exports.get = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const criteria = await Criteria.findOne({ hackathonId })
            .populate('createdBy', 'name email');

        if (!criteria) {
            return res.status(404).json({ message: 'No criteria defined for this hackathon' });
        }

        res.json({ criteria });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Delete criteria
exports.delete = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can delete criteria' });
        }

        const result = await Criteria.findOneAndDelete({ hackathonId });
        if (!result) {
            return res.status(404).json({ message: 'No criteria found' });
        }

        res.json({ message: 'Criteria deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
