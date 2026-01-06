// controllers/userController.js
const { validationResult } = require('express-validator');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Invite = require('../models/Invite');
const { sendInviteEmail, sendPasswordResetEmail } = require('../lib/sendEmail');
const audit = require('../services/auditService');

const signJWT = (user) => {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
};

exports.register = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

    const { name, email, password } = req.body;
    if (await User.findOne({ email })) return res.status(409).json({ message: 'Email exists' });

    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email, passwordHash: hash, role: 'participant' });
    const token = signJWT(user);

    // Audit log
    audit.log({
      action: audit.ACTIONS.USER_REGISTERED,
      actor: user,
      entityType: 'User',
      entityId: user._id,
      description: `New user registered: ${email}`,
      request: req
    });

    res.status(201).json({ user: { id: user._id, name: user.name, email: user.email, role: user.role }, token });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    console.log(email, password)
    const user = await User.findOne({ email });
    if (!user) {
      audit.log({
        action: audit.ACTIONS.USER_LOGIN_FAILED,
        description: `Failed login attempt for: ${email}`,
        payload: { metadata: { reason: 'user_not_found' } },
        request: req,
        status: 'failure'
      });
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      audit.log({
        action: audit.ACTIONS.USER_LOGIN_FAILED,
        actor: user,
        entityType: 'User',
        entityId: user._id,
        description: `Failed login attempt: wrong password`,
        request: req,
        status: 'failure'
      });
      return res.status(401).json({ message: 'Invalid credentials' });
    }
    if (!user.meta?.isActive) return res.status(403).json({ message: 'Account disabled' });
    
    const token = signJWT(user);
    
    // Audit successful login
    audit.log({
      action: audit.ACTIONS.USER_LOGIN,
      actor: user,
      entityType: 'User',
      entityId: user._id,
      description: `User logged in: ${email}`,
      request: req
    });
    
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.logout = async (req, res) => {
  // If using stateless JWTs you need a token revocation list to truly logout.
  // For now, return success and optionally record logout in DB for analytics.
  res.json({ message: 'Logged out' });
};

// invite model quick idea:
// Invite { email, role, token, createdAt, expiresAt, inviterId, used: Boolean }
exports.inviteUser = async (req, res) => {
  try {
    const { email, role } = req.body;
    if (await User.findOne({ email })) return res.status(409).json({ message: 'User already exists' });

    const token = crypto.randomBytes(32).toString('hex');
    const invite = await Invite.create({
      email,
      role,
      token,
      inviterId: req.user._id,
      expiresAt: new Date(Date.now() + 7*24*60*60*1000)
    });

    await sendInviteEmail(email, token, role);
    res.status(201).json({ message: 'Invite sent' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.acceptInvite = async (req, res) => {
  try {
    const { token, name, password } = req.body;
    const invite = await Invite.findOne({ token, used: false, expiresAt: { $gt: new Date() } });
    if (!invite) return res.status(400).json({ message: 'Invalid invite token' });
    if (await User.findOne({ email: invite.email })) return res.status(409).json({ message: 'User exists' });

    const hash = await bcrypt.hash(password, 12);
    const user = await User.create({ name, email: invite.email, passwordHash: hash, role: invite.role });
    invite.used = true;
    await invite.save();
    const jwtToken = signJWT(user);
    res.status(201).json({ token: jwtToken, user: { id: user._id, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.json({ message: 'If that email exists, you will receive reset instructions' });

    const token = crypto.randomBytes(32).toString('hex');
    // store in user.meta.resetToken with expiry or separate collection
    user.meta = user.meta || {};
    user.meta.resetToken = token;
    user.meta.resetExpires = new Date(Date.now() + 3600 * 1000);
    await user.save();

    await sendPasswordResetEmail(email, token);
    res.json({ message: 'If that email exists, you will receive reset instructions' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { token, password } = req.body;
    const user = await User.findOne({ 'meta.resetToken': token, 'meta.resetExpires': { $gt: new Date() } });
    if (!user) return res.status(400).json({ message: 'Invalid or expired token' });

    user.passwordHash = await bcrypt.hash(password, 12);
    delete user.meta.resetToken;
    delete user.meta.resetExpires;
    await user.save();
    res.json({ message: 'Password reset done. Login now.' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// Bulk create from JSON/CSV body. Use transactions for reliability.
exports.bulkCreate = async (req, res) => {
  const session = await mongoose.startSession();
  try {
    const users = req.body.users; // expect array of { name, email, role, password? }
    if (!Array.isArray(users) || users.length === 0) return res.status(400).json({ message: 'No users' });
    session.startTransaction();

    const created = [];
    for (const u of users) {
      if (!u.email || !u.name) continue;
      if (await User.findOne({ email: u.email })) continue;
      const pw = u.password || Math.random().toString(36).slice(2, 10);
      const hash = await bcrypt.hash(pw, 12);
      const user = await User.create([{
        name: u.name,
        email: u.email,
        passwordHash: hash,
        role: u.role || 'participant'
      }], { session });
      created.push({ id: user[0]._id, email: user[0].email, password: pw });
      // optionally email credentials
    }
    await session.commitTransaction();
    session.endSession();
    res.status(201).json({ createdCount: created.length, created });
  } catch (err) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: err.message });
  }
};

exports.seed = async (req, res) => {
  try {
    const sample = [
      { name: 'Admin', email: 'admin@example.com', password: 'Admin123!', role: 'admin' },
      { name: 'Organizer', email: 'org@example.com', password: 'Org123!', role: 'organizer' },
      { name: 'Judge', email: 'judge@example.com', password: 'Judge123!', role: 'judge' }
    ];
    const out = [];
    for (const s of sample) {
      if (await User.findOne({ email: s.email })) continue;
      const hash = await bcrypt.hash(s.password, 12);
      const user = await User.create({ name: s.name, email: s.email, passwordHash: hash, role: s.role });
      out.push({ email: user.email, password: s.password });
    }
    res.json({ seeded: out });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.listUsers = async (req, res) => {
  try {
    const { page = 1, q, role } = req.query;
    const filter = {};
    if (q) filter.$or = [{ name: new RegExp(q, 'i') }, { email: new RegExp(q, 'i') }];
    if (role) filter.role = role;
    const pageSize = 20;
    const users = await User.find(filter).skip((page-1)*pageSize).limit(pageSize);
    const total = await User.countDocuments(filter);
    res.json({ users, total });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.getUser = async (req, res) => {
  try {
    const { id } = req.params;
    // allow self or admin/organizer
    if (req.user.role !== 'admin' && req.user._id.toString() !== id && !['organizer'].includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden' });
    }
    const user = await User.findById(id).select('-passwordHash');
    if (!user) return res.status(404).json({ message: 'Not found' });
    res.json({ user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.updateUser = async (req, res) => {
  try {
    const { id } = req.params;
    if (req.user.role !== 'admin' && req.user._id.toString() !== id) return res.status(403).json({ message: 'Forbidden' });
    const allowed = ['name','profile','contactEmail'];
    const updates = {};
    for (const k of allowed) if (req.body[k] !== undefined) updates[k] = req.body[k];
    if (req.body.password && req.user._id.toString() === id) {
      updates.passwordHash = await bcrypt.hash(req.body.password, 12);
    }
    const user = await User.findByIdAndUpdate(id, updates, { new: true }).select('-passwordHash');
    res.json({ user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.changeRole = async (req, res) => {
  try {
    const { id } = req.params;
    const { role } = req.body;
    if (!['admin','organizer','judge','participant'].includes(role)) return res.status(400).json({ message: 'Invalid role' });
    const user = await User.findByIdAndUpdate(id, { role }, { new: true }).select('-passwordHash');
    res.json({ user });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.toggleActive = async (req, res) => {
  try {
    const { id } = req.params;
    const target = await User.findById(id);
    if (!target) return res.status(404).json({ message: 'Not found' });
    target.meta = target.meta || {};
    target.meta.isActive = !target.meta.isActive;
    await target.save();
    res.json({ id: target._id, isActive: target.meta.isActive });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

exports.deleteUser = async (req, res) => {
  try {
    // prefer soft delete: set meta.isActive false and mark deletedAt
    const { id } = req.params;
    const user = await User.findById(id);
    if (!user) return res.status(404).json({ message: 'Not found' });
    user.meta = user.meta || {};
    user.meta.isActive = false;
    user.meta.deletedAt = new Date();
    await user.save();
    res.json({ message: 'User soft deleted' });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};
