const mongoose = require('mongoose');

const TeamSchema = new mongoose.Schema({
    hackathonId: { type: mongoose.Types.ObjectId, ref: 'Hackathon', required: true, index: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    members: [{ userId: { type: mongoose.Types.ObjectId, ref: 'User' }, role: String }],
    contactEmail: String,
    createdAt: { type: Date, default: Date.now }
});

// Ensure unique team slug per hackathon
TeamSchema.index({ hackathonId: 1, slug: 1 }, { unique: true });

module.exports = mongoose.model('Team', TeamSchema);