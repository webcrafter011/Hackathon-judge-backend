const mongoose = require('mongoose');

const JoinRequestSchema = new mongoose.Schema({
    teamId: { type: mongoose.Types.ObjectId, ref: 'Team', required: true, index: true },
    userId: { type: mongoose.Types.ObjectId, ref: 'User', required: true, index: true },
    hackathonId: { type: mongoose.Types.ObjectId, ref: 'Hackathon', required: true, index: true },
    message: { type: String, maxlength: 500 },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'cancelled'], default: 'pending' },
    respondedBy: { type: mongoose.Types.ObjectId, ref: 'User' },
    respondedAt: Date
}, { timestamps: true });

// Prevent duplicate pending requests
JoinRequestSchema.index({ teamId: 1, userId: 1, status: 1 });

module.exports = mongoose.model('JoinRequest', JoinRequestSchema);
