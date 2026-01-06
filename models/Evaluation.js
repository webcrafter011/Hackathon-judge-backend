const mongoose = require('mongoose');

const EvaluationSchema = new mongoose.Schema({
    submissionId: { type: mongoose.Types.ObjectId, ref: 'Submission', required: true, index: true },
    hackathonId: { type: mongoose.Types.ObjectId, ref: 'Hackathon', required: true, index: true },
    judgeId: { type: mongoose.Types.ObjectId, ref: 'User', required: true, index: true },
    scores: [{
        key: String,        // matches criteria.key
        score: { type: Number, required: true },
        comment: String
    }],
    totalScore: { type: Number, required: true },
    status: { type: String, enum: ['draft', 'submitted', 'rejected'], default: 'draft' },
    submittedAt: Date,
    locked: { type: Boolean, default: false },
    meta: {
        ip: String,
        userAgent: String
    }
}, { timestamps: true });

// Prevent two evaluations by same judge for same submission (unless you want updating)
EvaluationSchema.index({ submissionId: 1, judgeId: 1 }, { unique: true });

module.exports = mongoose.model('Evaluation', EvaluationSchema);