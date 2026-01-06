const jwt = require('jsonwebtoken');
const User = require('../models/User');

const requireAuth = async (req, res, next) => {
    try {
        const auth = req.headers.authorization;
        if (!auth || !auth.startsWith('Bearer ')) return res.status(401).json({ message: 'Unauthorized' });
        const token = auth.split(' ')[1];
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(payload.sub);
        if (!user || !user.meta?.isActive) return res.status(401).json({ message: 'Unauthorized' });
        req.user = user;
        next();

    } catch (e) {
        return res.status(401).json({ message: 'Unauthorized', error: e.message });
    }
}

const requireRole = (...allowedRoles) => (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Unauthorized' });
    if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ message: 'You do not have permission to perform this operation' });
    }
    next();
};

// Optional auth - attaches user if token present, but doesn't require it
const optionalAuth = async (req, res, next) => {
    try {
        const auth = req.headers.authorization;
        if (!auth || !auth.startsWith('Bearer ')) {
            return next();
        }
        const token = auth.split(' ')[1];
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(payload.sub);
        if (user && user.meta?.isActive) {
            req.user = user;
        }
        next();
    } catch (e) {
        // Token invalid, but continue without user
        next();
    }
};

module.exports = {
    requireAuth,
    requireRole,
    optionalAuth
};