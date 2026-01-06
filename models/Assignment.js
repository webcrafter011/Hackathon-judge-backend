const mongoose = require('mongoose');

const AssignmentSchema = new mongoose.Schema({
    hackathonId: { type: mongoose.Types.ObjectId, ref: 'Hackathon', required: true, index: true },
    judgeId: { type: mongoose.Types.ObjectId, ref: 'User', required: true, index: true },
    teamIds: [{ type: mongoose.Types.ObjectId, ref: 'Team' }], // optional: limit judge to some teams
    assignedAt: { type: Date, default: Date.now },
    role: { type: String, enum: ['primary', 'secondary'], default: 'primary' }
});

AssignmentSchema.index({ hackathonId: 1, judgeId: 1 }, { unique: true });


module.exports = mongoose.model('Assignment', AssignmentSchema);