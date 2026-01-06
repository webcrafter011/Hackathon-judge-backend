const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, index: true },
  passwordHash: { type: String, required: true }, // store hashed password
  role: { type: String, enum: ['admin', 'organizer', 'judge', 'participant'], required: true },
  avatar: { type: String }, // URL to avatar image
  avatarAssetId: { type: mongoose.Types.ObjectId, ref: 'Asset' },
  profile: {
    bio: String,
    organization: String,
    skills: [String],
    socialLinks: {
      github: String,
      linkedin: String,
      twitter: String,
      website: String
    }
  },
  meta: {
    isActive: { type: Boolean, default: true },
    lastLoginAt: Date
  }
}, { timestamps: true });

module.exports = mongoose.model('User', UserSchema);