const mongoose = require('mongoose');

const HackathonSchema = new mongoose.Schema({
  title: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  description: String,
  
  // Dates
  startAt: { type: Date, required: true },
  endAt: { type: Date, required: true },
  submissionDeadline: { type: Date },
  
  // Media and Assets
  bannerAssetId: { type: mongoose.Types.ObjectId, ref: 'Asset' },
  assets: [{
    assetId: { type: mongoose.Types.ObjectId, ref: 'Asset' },
    label: String,
    type: { type: String, enum: ['poster', 'video', 'pdf', 'image', 'other'] }
  }],
  
  // Rules and Guidelines
  rules: { type: String },
  
  // Prizes
  prizes: [{
    rank: { type: Number, required: true },
    title: { type: String, required: true },
    description: String,
    value: String
  }],
  
  // Tags for filtering
  tags: [{ type: String }],
  
  // Visibility and Status
  visibility: { type: String, enum: ['public', 'private'], default: 'private' },
  status: { type: String, enum: ['draft', 'open', 'running', 'closed', 'archived'], default: 'draft' },
  
  // Organizer
  organizerId: { type: mongoose.Types.ObjectId, ref: 'User', required: true },
  contactEmail: { type: String },
  
  // Judges assigned to this hackathon
  judges: [{ type: mongoose.Types.ObjectId, ref: 'User' }],
  
  // Registration config
  registration: {
    open: { type: Boolean, default: false },
    maxTeams: Number,
    registrationDeadline: Date
  },
  
  // Team constraints
  teamConstraints: {
    minSize: { type: Number, default: 1 },
    maxSize: { type: Number, default: 5 },
    allowSolo: { type: Boolean, default: true }
  },
  
  // Scoring config
  scoringConfig: {
    totalScoreMax: { type: Number, default: 100 },
    allowPartialScores: { type: Boolean, default: true }
  }
}, { timestamps: true });

// Virtual to get registered team count (not stored, computed on query)
HackathonSchema.virtual('teamCount', {
  ref: 'Team',
  localField: '_id',
  foreignField: 'hackathonId',
  count: true
});

// Enable virtuals in JSON output
HackathonSchema.set('toJSON', { virtuals: true });
HackathonSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('Hackathon', HackathonSchema);