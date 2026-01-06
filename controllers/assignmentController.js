// controllers/assignmentController.js
const { validationResult } = require('express-validator');
const Assignment = require('../models/Assignment');
const Hackathon = require('../models/Hackathon');
const Team = require('../models/Team');
const User = require('../models/User');
const Evaluation = require('../models/Evaluation');

// Assign judge to hackathon (with optional team restrictions)
exports.assignJudge = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { hackathonId } = req.params;
        const { judgeId, teamIds, role } = req.body;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can assign judges' });
        }

        // Verify judge exists and has judge role
        const judge = await User.findById(judgeId);
        if (!judge) {
            return res.status(404).json({ message: 'Judge not found' });
        }
        if (judge.role !== 'judge' && judge.role !== 'admin') {
            return res.status(400).json({ message: 'User is not a judge' });
        }

        // Validate teamIds if provided
        if (teamIds && teamIds.length > 0) {
            const teams = await Team.find({ _id: { $in: teamIds }, hackathonId });
            if (teams.length !== teamIds.length) {
                return res.status(400).json({ message: 'Some teams do not exist in this hackathon' });
            }
        }

        // Create or update assignment
        let assignment = await Assignment.findOne({ hackathonId, judgeId });
        
        if (assignment) {
            assignment.teamIds = teamIds || [];
            assignment.role = role || assignment.role;
            await assignment.save();
        } else {
            assignment = await Assignment.create({
                hackathonId,
                judgeId,
                teamIds: teamIds || [],
                role: role || 'primary'
            });

            // Also add to hackathon's judges array if not already there
            if (!hackathon.judges.includes(judgeId)) {
                hackathon.judges.push(judgeId);
                await hackathon.save();
            }
        }

        const populated = await Assignment.findById(assignment._id)
            .populate('judgeId', 'name email')
            .populate('teamIds', 'name slug');

        res.status(201).json({ assignment: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Bulk assign judges
exports.bulkAssign = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { hackathonId } = req.params;
        const { assignments } = req.body; // [{ judgeId, teamIds?, role? }]

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can assign judges' });
        }

        const results = [];
        const errors_list = [];

        for (const item of assignments) {
            try {
                const judge = await User.findById(item.judgeId);
                if (!judge || (judge.role !== 'judge' && judge.role !== 'admin')) {
                    errors_list.push({ judgeId: item.judgeId, error: 'Invalid judge' });
                    continue;
                }

                const assignment = await Assignment.findOneAndUpdate(
                    { hackathonId, judgeId: item.judgeId },
                    {
                        hackathonId,
                        judgeId: item.judgeId,
                        teamIds: item.teamIds || [],
                        role: item.role || 'primary'
                    },
                    { upsert: true, new: true }
                );

                // Add to hackathon judges array
                if (!hackathon.judges.includes(item.judgeId)) {
                    hackathon.judges.push(item.judgeId);
                }

                results.push(assignment);
            } catch (e) {
                errors_list.push({ judgeId: item.judgeId, error: e.message });
            }
        }

        await hackathon.save();

        res.json({ 
            message: `${results.length} assignments created/updated`,
            assignments: results,
            errors: errors_list
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Auto-assign judges evenly across teams
exports.autoAssign = async (req, res) => {
    try {
        const { hackathonId } = req.params;
        const { judgesPerTeam = 2 } = req.body;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can auto-assign judges' });
        }

        // Get all judges for this hackathon
        const judges = hackathon.judges || [];
        if (judges.length === 0) {
            return res.status(400).json({ message: 'No judges assigned to this hackathon' });
        }

        // Get all teams
        const teams = await Team.find({ hackathonId });
        if (teams.length === 0) {
            return res.status(400).json({ message: 'No teams in this hackathon' });
        }

        // Clear existing assignments
        await Assignment.deleteMany({ hackathonId });

        // Round-robin assignment
        const assignmentMap = {}; // judgeId -> [teamIds]
        judges.forEach(j => assignmentMap[j.toString()] = []);

        let judgeIndex = 0;
        for (const team of teams) {
            for (let i = 0; i < judgesPerTeam && i < judges.length; i++) {
                const judgeId = judges[(judgeIndex + i) % judges.length].toString();
                assignmentMap[judgeId].push(team._id);
            }
            judgeIndex = (judgeIndex + 1) % judges.length;
        }

        // Create assignment documents
        const assignments = [];
        for (const [judgeId, teamIds] of Object.entries(assignmentMap)) {
            if (teamIds.length > 0) {
                const assignment = await Assignment.create({
                    hackathonId,
                    judgeId,
                    teamIds,
                    role: 'primary'
                });
                assignments.push(assignment);
            }
        }

        const populated = await Assignment.find({ hackathonId })
            .populate('judgeId', 'name email')
            .populate('teamIds', 'name slug');

        res.json({ 
            message: `Auto-assigned ${judges.length} judges to ${teams.length} teams`,
            assignments: populated,
            stats: {
                totalJudges: judges.length,
                totalTeams: teams.length,
                judgesPerTeam
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get all assignments for a hackathon
exports.listByHackathon = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        const assignments = await Assignment.find({ hackathonId })
            .populate('judgeId', 'name email avatar')
            .populate('teamIds', 'name slug')
            .sort({ assignedAt: -1 });

        // Calculate workload for each judge
        const workload = await Promise.all(assignments.map(async (a) => {
            const evaluationCount = await Evaluation.countDocuments({
                hackathonId,
                judgeId: a.judgeId._id,
                status: 'submitted'
            });
            const pendingCount = a.teamIds.length - evaluationCount;
            return {
                ...a.toObject(),
                workload: {
                    assigned: a.teamIds.length,
                    completed: evaluationCount,
                    pending: pendingCount > 0 ? pendingCount : 0
                }
            };
        }));

        res.json({ assignments: workload });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get my assignment (judge view)
exports.myAssignment = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const assignment = await Assignment.findOne({ hackathonId, judgeId: req.user._id })
            .populate('teamIds', 'name slug');

        if (!assignment) {
            return res.status(404).json({ message: 'You are not assigned to this hackathon' });
        }

        // Get teams with submission status
        const teams = await Team.find({ 
            _id: { $in: assignment.teamIds }
        }).populate('members.userId', 'name email');

        // Get my evaluations
        const evaluations = await Evaluation.find({
            hackathonId,
            judgeId: req.user._id
        });

        const evaluatedTeamIds = evaluations.map(e => e.submissionId?.toString());

        res.json({ 
            assignment,
            teams,
            stats: {
                assigned: teams.length,
                evaluated: evaluations.length
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Remove judge assignment
exports.removeAssignment = async (req, res) => {
    try {
        const { hackathonId, judgeId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can remove assignments' });
        }

        const assignment = await Assignment.findOneAndDelete({ hackathonId, judgeId });
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' });
        }

        // Optionally remove from hackathon judges array
        hackathon.judges = hackathon.judges.filter(j => j.toString() !== judgeId);
        await hackathon.save();

        res.json({ message: 'Assignment removed successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Update specific teams for a judge
exports.updateTeams = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { hackathonId, judgeId } = req.params;
        const { teamIds, action } = req.body; // action: 'add' | 'remove' | 'set'

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can update assignments' });
        }

        const assignment = await Assignment.findOne({ hackathonId, judgeId });
        if (!assignment) {
            return res.status(404).json({ message: 'Assignment not found' });
        }

        // Validate teams exist in hackathon
        const teams = await Team.find({ _id: { $in: teamIds }, hackathonId });
        if (teams.length !== teamIds.length) {
            return res.status(400).json({ message: 'Some teams do not exist in this hackathon' });
        }

        switch (action) {
            case 'add':
                const newTeams = teamIds.filter(t => !assignment.teamIds.includes(t));
                assignment.teamIds.push(...newTeams);
                break;
            case 'remove':
                assignment.teamIds = assignment.teamIds.filter(t => !teamIds.includes(t.toString()));
                break;
            case 'set':
            default:
                assignment.teamIds = teamIds;
        }

        await assignment.save();

        const populated = await Assignment.findById(assignment._id)
            .populate('judgeId', 'name email')
            .populate('teamIds', 'name slug');

        res.json({ assignment: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get workload summary for all judges
exports.workloadSummary = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        const assignments = await Assignment.find({ hackathonId })
            .populate('judgeId', 'name email');

        const summary = await Promise.all(assignments.map(async (a) => {
            const [submitted, draft, total] = await Promise.all([
                Evaluation.countDocuments({ hackathonId, judgeId: a.judgeId._id, status: 'submitted' }),
                Evaluation.countDocuments({ hackathonId, judgeId: a.judgeId._id, status: 'draft' }),
                a.teamIds.length
            ]);

            return {
                judge: a.judgeId,
                role: a.role,
                workload: {
                    assigned: total,
                    submitted,
                    draft,
                    pending: Math.max(0, total - submitted - draft)
                },
                completionRate: total > 0 ? Math.round((submitted / total) * 100) : 0
            };
        }));

        const overallStats = {
            totalJudges: summary.length,
            totalAssignments: summary.reduce((sum, s) => sum + s.workload.assigned, 0),
            totalCompleted: summary.reduce((sum, s) => sum + s.workload.submitted, 0),
            averageCompletion: summary.length > 0 
                ? Math.round(summary.reduce((sum, s) => sum + s.completionRate, 0) / summary.length)
                : 0
        };

        res.json({ summary, overallStats });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
