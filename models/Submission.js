const mongoose = require('mongoose');

const SubmissionSchema = new mongoose.Schema({
    teamId: { type: mongoose.Types.ObjectId, ref: 'Team', required: true, index: true },
    hackathonId: { type: mongoose.Types.ObjectId, ref: 'Hackathon', required: true, index: true },
    title: String,
    description: String,
    repoUrl: String,
    demoUrl: String,
    assets: [{ type: mongoose.Types.ObjectId, ref: 'Asset' }],
    submittedAt: { type: Date, default: Date.now },
    isFinal: { type: Boolean, default: true } // if drafts allowed
}, { timestamps: true });

module.exports = mongoose.model('Submission', SubmissionSchema);