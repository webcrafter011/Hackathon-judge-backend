// controllers/evaluationController.js
const { validationResult } = require('express-validator');
const Evaluation = require('../models/Evaluation');
const Submission = require('../models/Submission');
const Hackathon = require('../models/Hackathon');
const Criteria = require('../models/Criteria');
const Team = require('../models/Team');
const audit = require('../services/auditService');

// Create or update evaluation
exports.createOrUpdate = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { submissionId, scores, status } = req.body;

        const submission = await Submission.findById(submissionId).populate('hackathonId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        const hackathon = submission.hackathonId;

        // Check if user is a judge for this hackathon
        const isJudge = hackathon.judges?.some(j => j.toString() === req.user._id.toString());
        const isAdmin = req.user.role === 'admin';
        if (!isJudge && !isAdmin) {
            return res.status(403).json({ message: 'You are not a judge for this hackathon' });
        }

        // Check hackathon status
        if (!['running', 'closed'].includes(hackathon.status)) {
            return res.status(400).json({ message: 'Hackathon is not in a judging phase' });
        }

        // Get criteria for validation
        const criteria = await Criteria.findOne({ hackathonId: hackathon._id });
        if (!criteria) {
            return res.status(400).json({ message: 'No criteria defined for this hackathon' });
        }

        // Validate scores match criteria
        const criteriaKeys = criteria.items.map(i => i.key);
        for (const score of scores) {
            if (!criteriaKeys.includes(score.key)) {
                return res.status(400).json({ message: `Invalid criteria key: ${score.key}` });
            }
            const criteriaItem = criteria.items.find(i => i.key === score.key);
            if (score.score < 0 || score.score > criteriaItem.maxScore) {
                return res.status(400).json({ 
                    message: `Score for ${score.key} must be between 0 and ${criteriaItem.maxScore}` 
                });
            }
        }

        // Calculate total score (weighted)
        let totalScore = 0;
        let totalWeight = 0;
        for (const score of scores) {
            const criteriaItem = criteria.items.find(i => i.key === score.key);
            const weight = criteriaItem.weight || 1;
            totalScore += (score.score / criteriaItem.maxScore) * weight;
            totalWeight += weight;
        }
        // Normalize to hackathon's totalScoreMax
        const normalizedTotal = (totalScore / totalWeight) * (hackathon.scoringConfig?.totalScoreMax || 100);

        // Check for existing evaluation
        let evaluation = await Evaluation.findOne({ submissionId, judgeId: req.user._id });

        if (evaluation) {
            if (evaluation.locked) {
                return res.status(400).json({ message: 'Evaluation is locked and cannot be modified' });
            }
            evaluation.scores = scores;
            evaluation.totalScore = normalizedTotal;
            if (status) evaluation.status = status;
            if (status === 'submitted') {
                evaluation.submittedAt = new Date();
            }
            await evaluation.save();
        } else {
            evaluation = await Evaluation.create({
                submissionId,
                hackathonId: hackathon._id,
                judgeId: req.user._id,
                scores,
                totalScore: normalizedTotal,
                status: status || 'draft',
                submittedAt: status === 'submitted' ? new Date() : null,
                meta: {
                    ip: req.ip,
                    userAgent: req.get('User-Agent')
                }
            });
        }

        const populated = await Evaluation.findById(evaluation._id)
            .populate('submissionId', 'title teamId')
            .populate('judgeId', 'name email');

        // Audit log
        audit.log({
            action: evaluation.isNew ? audit.ACTIONS.EVALUATION_CREATED : audit.ACTIONS.EVALUATION_UPDATED,
            actor: req.user,
            entityType: 'Evaluation',
            entityId: evaluation._id,
            description: `Evaluation ${evaluation.isNew ? 'created' : 'updated'} for submission`,
            payload: { metadata: { submissionId, totalScore: normalizedTotal, status: evaluation.status } },
            request: req
        });

        res.json({ evaluation: populated });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get evaluation by ID
exports.get = async (req, res) => {
    try {
        const { id } = req.params;

        const evaluation = await Evaluation.findById(id)
            .populate('submissionId', 'title description teamId')
            .populate('judgeId', 'name email')
            .populate('hackathonId', 'title slug');

        if (!evaluation) {
            return res.status(404).json({ message: 'Evaluation not found' });
        }

        // Check access
        const isJudge = evaluation.judgeId._id.toString() === req.user._id.toString();
        const hackathon = await Hackathon.findById(evaluation.hackathonId);
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';

        if (!isJudge && !isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Access denied' });
        }

        res.json({ evaluation });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get my evaluation for a submission
exports.myEvaluation = async (req, res) => {
    try {
        const { submissionId } = req.params;

        const evaluation = await Evaluation.findOne({ submissionId, judgeId: req.user._id })
            .populate('submissionId', 'title description teamId');

        res.json({ evaluation });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List evaluations for a submission (organizer/admin only)
exports.listBySubmission = async (req, res) => {
    try {
        const { submissionId } = req.params;

        const submission = await Submission.findById(submissionId).populate('hackathonId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        const hackathon = submission.hackathonId;
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';

        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can view all evaluations' });
        }

        const evaluations = await Evaluation.find({ submissionId })
            .populate('judgeId', 'name email')
            .sort({ createdAt: -1 });

        res.json({ evaluations });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List my evaluations for a hackathon (judge view)
exports.myEvaluations = async (req, res) => {
    try {
        const { hackathonId } = req.params;
        const { status } = req.query;

        const filter = { hackathonId, judgeId: req.user._id };
        if (status) filter.status = status;

        const evaluations = await Evaluation.find(filter)
            .populate({
                path: 'submissionId',
                select: 'title description teamId',
                populate: { path: 'teamId', select: 'name slug' }
            })
            .sort({ updatedAt: -1 });

        res.json({ evaluations });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get submissions assigned to judge for evaluation
exports.getAssignedSubmissions = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check if user is a judge
        const isJudge = hackathon.judges?.some(j => j.toString() === req.user._id.toString());
        if (!isJudge && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'You are not a judge for this hackathon' });
        }

        // Get all final submissions for this hackathon
        const submissions = await Submission.find({ hackathonId, isFinal: true })
            .populate('teamId', 'name slug members')
            .sort({ submittedAt: -1 });

        // Get judge's evaluations
        const evaluations = await Evaluation.find({ hackathonId, judgeId: req.user._id });
        const evaluatedIds = evaluations.map(e => e.submissionId.toString());

        // Mark which ones are evaluated
        const result = submissions.map(s => ({
            submission: s,
            evaluated: evaluatedIds.includes(s._id.toString()),
            evaluation: evaluations.find(e => e.submissionId.toString() === s._id.toString())
        }));

        res.json({ 
            submissions: result,
            stats: {
                total: submissions.length,
                evaluated: evaluations.length,
                pending: submissions.length - evaluations.length
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Submit evaluation (finalize)
exports.submit = async (req, res) => {
    try {
        const { id } = req.params;

        const evaluation = await Evaluation.findById(id);
        if (!evaluation) {
            return res.status(404).json({ message: 'Evaluation not found' });
        }

        if (evaluation.judgeId.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
            return res.status(403).json({ message: 'You can only submit your own evaluations' });
        }

        if (evaluation.locked) {
            return res.status(400).json({ message: 'Evaluation is already locked' });
        }

        evaluation.status = 'submitted';
        evaluation.submittedAt = new Date();
        await evaluation.save();

        res.json({ evaluation, message: 'Evaluation submitted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Lock evaluation (organizer/admin only)
exports.lock = async (req, res) => {
    try {
        const { id } = req.params;

        const evaluation = await Evaluation.findById(id).populate('hackathonId');
        if (!evaluation) {
            return res.status(404).json({ message: 'Evaluation not found' });
        }

        const hackathon = evaluation.hackathonId;
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';

        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer or admin can lock evaluations' });
        }

        evaluation.locked = true;
        await evaluation.save();

        res.json({ evaluation, message: 'Evaluation locked' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get leaderboard for a hackathon
exports.leaderboard = async (req, res) => {
    try {
        const { hackathonId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Only show leaderboard if hackathon is closed or user is organizer/admin
        const isOrganizer = hackathon.organizerId.toString() === req.user?._id?.toString();
        const isAdmin = req.user?.role === 'admin';

        if (hackathon.status !== 'closed' && !isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Leaderboard is not available yet' });
        }

        // Aggregate scores by submission
        const results = await Evaluation.aggregate([
            { $match: { hackathonId: hackathon._id, status: 'submitted' } },
            {
                $group: {
                    _id: '$submissionId',
                    avgScore: { $avg: '$totalScore' },
                    totalScore: { $sum: '$totalScore' },
                    evaluationCount: { $sum: 1 },
                    scores: { $push: '$totalScore' }
                }
            },
            { $sort: { avgScore: -1 } }
        ]);

        // Populate submission and team info
        const populatedResults = await Promise.all(results.map(async (r, index) => {
            const submission = await Submission.findById(r._id)
                .populate('teamId', 'name slug');
            return {
                rank: index + 1,
                submission: {
                    id: submission._id,
                    title: submission.title,
                    team: submission.teamId
                },
                avgScore: Math.round(r.avgScore * 100) / 100,
                totalScore: Math.round(r.totalScore * 100) / 100,
                evaluationCount: r.evaluationCount
            };
        }));

        res.json({ leaderboard: populatedResults, hackathon: { title: hackathon.title, status: hackathon.status } });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Delete evaluation (judge can delete own draft, admin can delete any)
exports.delete = async (req, res) => {
    try {
        const { id } = req.params;

        const evaluation = await Evaluation.findById(id);
        if (!evaluation) {
            return res.status(404).json({ message: 'Evaluation not found' });
        }

        const isOwner = evaluation.judgeId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';

        if (!isOwner && !isAdmin) {
            return res.status(403).json({ message: 'Access denied' });
        }

        if (isOwner && evaluation.status !== 'draft') {
            return res.status(400).json({ message: 'Can only delete draft evaluations' });
        }

        if (evaluation.locked && !isAdmin) {
            return res.status(400).json({ message: 'Cannot delete locked evaluation' });
        }

        await Evaluation.findByIdAndDelete(id);

        res.json({ message: 'Evaluation deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
