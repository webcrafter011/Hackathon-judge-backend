// models/Invite.js
const mongoose = require('mongoose');
const InviteSchema = new mongoose.Schema({
  email: { type: String, required: true, index: true },
  role: { type: String, enum: ['judge','organizer','participant'], default: 'participant' },
  token: { type: String, required: true, unique: true },
  inviterId: { type: mongoose.Types.ObjectId, ref: 'User' },
  used: { type: Boolean, default: false },
  expiresAt: Date,
}, { timestamps: true });
module.exports = mongoose.model('Invite', InviteSchema);
