// controllers/submissionController.js
const { validationResult } = require('express-validator');
const Submission = require('../models/Submission');
const Team = require('../models/Team');
const Hackathon = require('../models/Hackathon');

// Create or update submission (one submission per team per hackathon)
exports.createOrUpdate = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { teamId, title, description, repoUrl, demoUrl, isFinal } = req.body;

        // Get team and verify membership
        const team = await Team.findById(teamId).populate('hackathonId');
        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if user is a member of the team
        const isMember = team.members.some(m => m.userId.toString() === req.user._id.toString());
        if (!isMember && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'You are not a member of this team' });
        }

        const hackathon = team.hackathonId;

        // Check hackathon status allows submissions
        if (!['running', 'open'].includes(hackathon.status)) {
            return res.status(400).json({ message: 'Hackathon is not accepting submissions' });
        }

        // Check submission deadline
        const deadline = hackathon.submissionDeadline || hackathon.endAt;
        if (new Date() > deadline) {
            return res.status(400).json({ message: 'Submission deadline has passed' });
        }

        // if (new Date() < hackathon.startAt) {
        //     return res.status(400).json({ message: 'Hackathon has not started yet' });
        // }

        // Check for existing submission
        let submission = await Submission.findOne({ teamId, hackathonId: hackathon._id });

        if (submission) {
            // Update existing submission
            if (title !== undefined) submission.title = title;
            if (description !== undefined) submission.description = description;
            if (repoUrl !== undefined) submission.repoUrl = repoUrl;
            if (demoUrl !== undefined) submission.demoUrl = demoUrl;
            if (isFinal !== undefined) submission.isFinal = isFinal;
            submission.submittedAt = new Date();

            await submission.save();
        } else {
            // Create new submission
            submission = await Submission.create({
                teamId,
                hackathonId: hackathon._id,
                title,
                description,
                repoUrl,
                demoUrl,
                isFinal: isFinal !== undefined ? isFinal : true
            });
        }

        const populated = await Submission.findById(submission._id)
            .populate('teamId', 'name slug')
            .populate('hackathonId', 'title slug');

        res.status(submission.isNew ? 201 : 200).json({ submission: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get submission by ID
exports.get = async (req, res) => {
    try {
        const { id } = req.params;

        const submission = await Submission.findById(id)
            .populate('teamId', 'name slug members')
            .populate('hackathonId', 'title slug status')
            .populate('assets');

        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        res.json({ submission });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get submission by team ID
exports.getByTeam = async (req, res) => {
    try {
        const { teamId } = req.params;

        const submission = await Submission.findOne({ teamId })
            .populate('teamId', 'name slug members')
            .populate('hackathonId', 'title slug status')
            .populate('assets');

        if (!submission) {
            return res.status(404).json({ message: 'No submission found for this team' });
        }

        res.json({ submission });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List submissions for a hackathon
exports.listByHackathon = async (req, res) => {
    try {
        const { hackathonId } = req.params;
        const { page = 1, isFinal } = req.query;
        const pageSize = 20;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check access - only organizer, admin, or judges can see all submissions
        const isOrganizer = hackathon.organizerId.toString() === req.user?._id?.toString();
        const isAdmin = req.user?.role === 'admin';
        const isJudge = hackathon.judges?.some(j => j.toString() === req.user?._id?.toString());

        if (!isOrganizer && !isAdmin && !isJudge) {
            // Participants can only see their own team's submission
            if (req.user) {
                const team = await Team.findOne({ hackathonId, 'members.userId': req.user._id });
                if (team) {
                    const submission = await Submission.findOne({ teamId: team._id })
                        .populate('teamId', 'name slug')
                        .populate('hackathonId', 'title slug');
                    return res.json({ submissions: submission ? [submission] : [], total: submission ? 1 : 0 });
                }
            }
            return res.status(403).json({ message: 'Access denied' });
        }

        const filter = { hackathonId };
        if (isFinal !== undefined) {
            filter.isFinal = isFinal === 'true';
        }

        const submissions = await Submission.find(filter)
            .populate('teamId', 'name slug members')
            .populate('assets')
            .sort({ submittedAt: -1 })
            .skip((page - 1) * pageSize)
            .limit(pageSize);

        const total = await Submission.countDocuments(filter);

        res.json({ submissions, total, page: parseInt(page), pages: Math.ceil(total / pageSize) });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Mark submission as final
exports.markFinal = async (req, res) => {
    try {
        const { id } = req.params;

        const submission = await Submission.findById(id).populate('teamId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        // Check if user is a member of the team
        const isMember = submission.teamId.members.some(m => m.userId.toString() === req.user._id.toString());
        if (!isMember && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'You are not a member of this team' });
        }

        submission.isFinal = true;
        submission.submittedAt = new Date();
        await submission.save();

        res.json({ submission, message: 'Submission marked as final' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Delete submission (team leader or admin only)
exports.delete = async (req, res) => {
    try {
        const { id } = req.params;

        const submission = await Submission.findById(id).populate('teamId').populate('hackathonId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        // Check permission
        const isLeader = submission.teamId.members.some(
            m => m.userId.toString() === req.user._id.toString() && m.role === 'leader'
        );
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can delete submission' });
        }

        // Check if hackathon allows deletion
        const hackathon = submission.hackathonId;
        if (hackathon.status === 'closed' || hackathon.status === 'archived') {
            return res.status(400).json({ message: 'Cannot delete submission after hackathon is closed' });
        }

        await Submission.findByIdAndDelete(id);

        res.json({ message: 'Submission deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get my team's submission for a hackathon
exports.mySubmission = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        // Find user's team for this hackathon
        const team = await Team.findOne({ hackathonId, 'members.userId': req.user._id });
        if (!team) {
            return res.status(404).json({ message: 'You are not in a team for this hackathon' });
        }

        const submission = await Submission.findOne({ teamId: team._id })
            .populate('teamId', 'name slug members')
            .populate('hackathonId', 'title slug status submissionDeadline endAt')
            .populate('assets');

        res.json({ submission, team: { id: team._id, name: team.name } });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Add asset to submission
exports.addAsset = async (req, res) => {
    try {
        const { id } = req.params;
        const { assetId } = req.body;

        const submission = await Submission.findById(id).populate('teamId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        // Check if user is a member of the team
        const isMember = submission.teamId.members.some(m => m.userId.toString() === req.user._id.toString());
        if (!isMember && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'You are not a member of this team' });
        }

        if (!submission.assets.includes(assetId)) {
            submission.assets.push(assetId);
            await submission.save();
        }

        const populated = await Submission.findById(id).populate('assets');
        res.json({ submission: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Remove asset from submission
exports.removeAsset = async (req, res) => {
    try {
        const { id, assetId } = req.params;

        const submission = await Submission.findById(id).populate('teamId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        // Check if user is a member of the team
        const isMember = submission.teamId.members.some(m => m.userId.toString() === req.user._id.toString());
        if (!isMember && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'You are not a member of this team' });
        }

        submission.assets = submission.assets.filter(a => a.toString() !== assetId);
        await submission.save();

        const populated = await Submission.findById(id).populate('assets');
        res.json({ submission: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
