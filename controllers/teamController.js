// controllers/teamController.js
const { validationResult } = require('express-validator');
const mongoose = require('mongoose');
const Team = require('../models/Team');
const Hackathon = require('../models/Hackathon');
const User = require('../models/User');
const JoinRequest = require('../models/JoinRequest');

// Helper to generate slug from name
const generateSlug = (name) => {
    return name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
};

// Create a new team
exports.create = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { hackathonId, name, contactEmail } = req.body;

        // Check hackathon exists and registration is open
        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        if (!hackathon.registration?.open) {
            return res.status(400).json({ message: 'Registration is not open for this hackathon' });
        }

        if (hackathon.registration?.registrationDeadline && new Date() > hackathon.registration.registrationDeadline) {
            return res.status(400).json({ message: 'Registration deadline has passed' });
        }

        // Check max teams limit
        if (hackathon.registration?.maxTeams) {
            const teamCount = await Team.countDocuments({ hackathonId });
            if (teamCount >= hackathon.registration.maxTeams) {
                return res.status(400).json({ message: 'Maximum team limit reached for this hackathon' });
            }
        }

        // Check if user is already in a team for this hackathon
        const existingTeam = await Team.findOne({
            hackathonId,
            'members.userId': req.user._id
        });
        if (existingTeam) {
            return res.status(409).json({ message: 'You are already in a team for this hackathon' });
        }

        // Generate unique slug
        let slug = generateSlug(name);
        const existingSlug = await Team.findOne({ hackathonId, slug });
        if (existingSlug) {
            slug = `${slug}-${Date.now()}`;
        }

        const team = await Team.create({
            hackathonId,
            name,
            slug,
            contactEmail: contactEmail || req.user.email,
            members: [{
                userId: req.user._id,
                role: 'leader'
            }]
        });

        const populated = await Team.findById(team._id)
            .populate('members.userId', 'name email')
            .populate('hackathonId', 'title slug');

        res.status(201).json({ team: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get team by ID
exports.get = async (req, res) => {
    try {
        const { id } = req.params;

        const team = await Team.findById(id)
            .populate('members.userId', 'name email profile')
            .populate('hackathonId', 'title slug status');

        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        res.json({ team });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Update team
exports.update = async (req, res) => {
    try {
        const { id } = req.params;
        const team = await Team.findById(id);

        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if user is team leader or admin
        const isLeader = team.members.some(m => m.userId.toString() === req.user._id.toString() && m.role === 'leader');
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can update team' });
        }

        const allowedFields = ['name', 'contactEmail'];
        const updates = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        // Regenerate slug if name changed
        if (updates.name && updates.name !== team.name) {
            let slug = generateSlug(updates.name);
            const existing = await Team.findOne({ hackathonId: team.hackathonId, slug, _id: { $ne: id } });
            if (existing) {
                slug = `${slug}-${Date.now()}`;
            }
            updates.slug = slug;
        }

        const updated = await Team.findByIdAndUpdate(id, updates, { new: true })
            .populate('members.userId', 'name email')
            .populate('hackathonId', 'title slug');

        res.json({ team: updated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Request to join a team
exports.requestToJoin = async (req, res) => {
    try {
        const { id } = req.params;
        const { message } = req.body;

        const team = await Team.findById(id).populate('hackathonId');
        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        const hackathon = team.hackathonId;

        // Check registration is open
        if (!hackathon.registration?.open) {
            return res.status(400).json({ message: 'Registration is closed' });
        }

        // Check if user is already in a team for this hackathon
        const existingTeam = await Team.findOne({
            hackathonId: hackathon._id,
            'members.userId': req.user._id
        });
        if (existingTeam) {
            return res.status(409).json({ message: 'You are already in a team for this hackathon' });
        }

        // Check team size constraints
        if (hackathon.teamConstraints?.maxSize && team.members.length >= hackathon.teamConstraints.maxSize) {
            return res.status(400).json({ message: 'Team is full' });
        }

        // Check for existing pending request
        const existingRequest = await JoinRequest.findOne({
            teamId: id,
            userId: req.user._id,
            status: 'pending'
        });
        if (existingRequest) {
            return res.status(409).json({ message: 'You already have a pending request to join this team' });
        }

        const joinRequest = await JoinRequest.create({
            teamId: id,
            userId: req.user._id,
            hackathonId: hackathon._id,
            message: message || ''
        });

        const populated = await JoinRequest.findById(joinRequest._id)
            .populate('userId', 'name email')
            .populate('teamId', 'name slug');

        res.status(201).json({ request: populated, message: 'Join request sent successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get join requests for a team (leader only)
exports.getJoinRequests = async (req, res) => {
    try {
        const { id } = req.params;
        const { status = 'pending' } = req.query;

        const team = await Team.findById(id);
        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if user is team leader or admin
        const isLeader = team.members.some(m => m.userId.toString() === req.user._id.toString() && m.role === 'leader');
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can view join requests' });
        }

        const filter = { teamId: id };
        if (status && status !== 'all') {
            filter.status = status;
        }

        const requests = await JoinRequest.find(filter)
            .populate('userId', 'name email profile')
            .sort({ createdAt: -1 });

        res.json({ requests });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Approve join request (leader only)
exports.approveRequest = async (req, res) => {
    try {
        const { id, requestId } = req.params;

        const team = await Team.findById(id).populate('hackathonId');
        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if user is team leader or admin
        const isLeader = team.members.some(m => m.userId.toString() === req.user._id.toString() && m.role === 'leader');
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can approve requests' });
        }

        const joinRequest = await JoinRequest.findById(requestId);
        if (!joinRequest || joinRequest.teamId.toString() !== id) {
            return res.status(404).json({ message: 'Join request not found' });
        }

        if (joinRequest.status !== 'pending') {
            return res.status(400).json({ message: 'Request is no longer pending' });
        }

        const hackathon = team.hackathonId;

        // Check team size constraints again
        if (hackathon.teamConstraints?.maxSize && team.members.length >= hackathon.teamConstraints.maxSize) {
            return res.status(400).json({ message: 'Team is full' });
        }

        // Check if user is already in a team
        const existingTeam = await Team.findOne({
            hackathonId: hackathon._id,
            'members.userId': joinRequest.userId
        });
        if (existingTeam) {
            joinRequest.status = 'rejected';
            joinRequest.respondedBy = req.user._id;
            joinRequest.respondedAt = new Date();
            await joinRequest.save();
            return res.status(409).json({ message: 'User is already in another team' });
        }

        // Add user to team
        team.members.push({
            userId: joinRequest.userId,
            role: 'member'
        });
        await team.save();

        // Update request status
        joinRequest.status = 'approved';
        joinRequest.respondedBy = req.user._id;
        joinRequest.respondedAt = new Date();
        await joinRequest.save();

        // Reject all other pending requests from this user for this hackathon
        await JoinRequest.updateMany(
            { userId: joinRequest.userId, hackathonId: hackathon._id, status: 'pending', _id: { $ne: requestId } },
            { status: 'cancelled', respondedAt: new Date() }
        );

        const populated = await Team.findById(id)
            .populate('members.userId', 'name email')
            .populate('hackathonId', 'title slug');

        res.json({ team: populated, message: 'Request approved successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Reject join request (leader only)
exports.rejectRequest = async (req, res) => {
    try {
        const { id, requestId } = req.params;

        const team = await Team.findById(id);
        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if user is team leader or admin
        const isLeader = team.members.some(m => m.userId.toString() === req.user._id.toString() && m.role === 'leader');
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can reject requests' });
        }

        const joinRequest = await JoinRequest.findById(requestId);
        if (!joinRequest || joinRequest.teamId.toString() !== id) {
            return res.status(404).json({ message: 'Join request not found' });
        }

        if (joinRequest.status !== 'pending') {
            return res.status(400).json({ message: 'Request is no longer pending' });
        }

        joinRequest.status = 'rejected';
        joinRequest.respondedBy = req.user._id;
        joinRequest.respondedAt = new Date();
        await joinRequest.save();

        res.json({ message: 'Request rejected successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Cancel own join request
exports.cancelRequest = async (req, res) => {
    try {
        const { requestId } = req.params;

        const joinRequest = await JoinRequest.findById(requestId);
        if (!joinRequest) {
            return res.status(404).json({ message: 'Join request not found' });
        }

        if (joinRequest.userId.toString() !== req.user._id.toString()) {
            return res.status(403).json({ message: 'You can only cancel your own requests' });
        }

        if (joinRequest.status !== 'pending') {
            return res.status(400).json({ message: 'Request is no longer pending' });
        }

        joinRequest.status = 'cancelled';
        joinRequest.respondedAt = new Date();
        await joinRequest.save();

        res.json({ message: 'Request cancelled successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get my join requests
exports.myJoinRequests = async (req, res) => {
    try {
        const { status } = req.query;

        const filter = { userId: req.user._id };
        if (status && status !== 'all') {
            filter.status = status;
        }

        const requests = await JoinRequest.find(filter)
            .populate('teamId', 'name slug')
            .populate('hackathonId', 'title slug')
            .sort({ createdAt: -1 });

        res.json({ requests });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Leave a team
exports.leave = async (req, res) => {
    try {
        const { id } = req.params;
        const team = await Team.findById(id);

        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        const memberIndex = team.members.findIndex(m => m.userId.toString() === req.user._id.toString());
        if (memberIndex === -1) {
            return res.status(400).json({ message: 'You are not a member of this team' });
        }

        const member = team.members[memberIndex];

        // If leader is leaving and there are other members, transfer leadership
        if (member.role === 'leader' && team.members.length > 1) {
            team.members.splice(memberIndex, 1);
            // Assign new leader to first remaining member
            team.members[0].role = 'leader';
        } else if (team.members.length === 1) {
            // Last member leaving - delete team
            await Team.findByIdAndDelete(id);
            return res.json({ message: 'Team deleted as you were the last member' });
        } else {
            team.members.splice(memberIndex, 1);
        }

        await team.save();

        res.json({ message: 'Left team successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Remove a member (leader only)
exports.removeMember = async (req, res) => {
    try {
        const { id, userId } = req.params;
        const team = await Team.findById(id);

        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if requester is team leader or admin
        const isLeader = team.members.some(m => m.userId.toString() === req.user._id.toString() && m.role === 'leader');
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can remove members' });
        }

        // Can't remove yourself via this endpoint
        if (userId === req.user._id.toString()) {
            return res.status(400).json({ message: 'Use leave endpoint to remove yourself' });
        }

        const memberIndex = team.members.findIndex(m => m.userId.toString() === userId);
        if (memberIndex === -1) {
            return res.status(404).json({ message: 'Member not found in team' });
        }

        team.members.splice(memberIndex, 1);
        await team.save();

        const populated = await Team.findById(id)
            .populate('members.userId', 'name email');

        res.json({ team: populated, message: 'Member removed successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Transfer leadership
exports.transferLeadership = async (req, res) => {
    try {
        const { id } = req.params;
        const { newLeaderId } = req.body;

        const team = await Team.findById(id);
        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if requester is current leader
        const currentLeaderIndex = team.members.findIndex(
            m => m.userId.toString() === req.user._id.toString() && m.role === 'leader'
        );
        if (currentLeaderIndex === -1 && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'Only current leader or admin can transfer leadership' });
        }

        // Check if new leader is a member
        const newLeaderIndex = team.members.findIndex(m => m.userId.toString() === newLeaderId);
        if (newLeaderIndex === -1) {
            return res.status(400).json({ message: 'New leader must be a team member' });
        }

        // Transfer leadership
        if (currentLeaderIndex !== -1) {
            team.members[currentLeaderIndex].role = 'member';
        }
        team.members[newLeaderIndex].role = 'leader';

        await team.save();

        const populated = await Team.findById(id)
            .populate('members.userId', 'name email');

        res.json({ team: populated, message: 'Leadership transferred successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get my teams
exports.myTeams = async (req, res) => {
    try {
        const teams = await Team.find({ 'members.userId': req.user._id })
            .populate('hackathonId', 'title slug status startAt endAt')
            .populate('members.userId', 'name email');

        res.json({ teams });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List teams for a hackathon (public)
exports.listByHackathon = async (req, res) => {
    try {
        const { hackathonId } = req.params;
        const { page = 1 } = req.query;
        const pageSize = 20;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        const teams = await Team.find({ hackathonId })
            .populate('members.userId', 'name email')
            .skip((page - 1) * pageSize)
            .limit(pageSize);

        const total = await Team.countDocuments({ hackathonId });

        res.json({ teams, total, page: parseInt(page), pages: Math.ceil(total / pageSize) });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Delete team (leader or admin only)
exports.delete = async (req, res) => {
    try {
        const { id } = req.params;
        const team = await Team.findById(id);

        if (!team) {
            return res.status(404).json({ message: 'Team not found' });
        }

        // Check if user is team leader or admin
        const isLeader = team.members.some(m => m.userId.toString() === req.user._id.toString() && m.role === 'leader');
        const isAdmin = req.user.role === 'admin';

        if (!isLeader && !isAdmin) {
            return res.status(403).json({ message: 'Only team leader or admin can delete team' });
        }

        await Team.findByIdAndDelete(id);

        res.json({ message: 'Team deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
