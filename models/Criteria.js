const mongoose = require('mongoose');

const CriteriaSchema = new mongoose.Schema({
  hackathonId: { type: mongoose.Types.ObjectId, ref: 'Hackathon', required: true, index: true },
  items: [{
    key: String,           // e.g. "innovation"
    label: String,         // e.g. "Innovation"
    maxScore: { type: Number, default: 10 },
    weight: { type: Number, default: 1 } // used if you want weighted total
  }],
  createdBy: { type: mongoose.Types.ObjectId, ref: 'User' }
}, { timestamps: true });

module.exports = mongoose.model('Criteria', CriteriaSchema)