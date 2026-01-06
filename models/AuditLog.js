const mongoose = require('mongoose');

const AuditLogSchema = new mongoose.Schema({
    // Who performed the action
    actorId: { type: mongoose.Types.ObjectId, ref: 'User', index: true },
    actorEmail: { type: String }, // Denormalized for quick access
    actorRole: { type: String },
    
    // What action was performed
    action: { type: String, required: true, index: true },
    category: { 
        type: String, 
        enum: ['auth', 'hackathon', 'team', 'submission', 'evaluation', 'user', 'asset', 'system'],
        required: true,
        index: true
    },
    
    // What entity was affected
    entityType: { type: String, index: true },
    entityId: { type: mongoose.Types.ObjectId, index: true },
    entityName: { type: String }, // Denormalized (e.g., hackathon title)
    
    // Action details
    description: { type: String },
    payload: {
        before: mongoose.Schema.Types.Mixed, // State before change
        after: mongoose.Schema.Types.Mixed,  // State after change
        changes: mongoose.Schema.Types.Mixed, // Diff of what changed
        metadata: mongoose.Schema.Types.Mixed // Additional context
    },
    
    // Request context
    request: {
        ip: { type: String },
        userAgent: { type: String },
        method: { type: String },
        path: { type: String }
    },
    
    // Status
    status: { type: String, enum: ['success', 'failure', 'warning'], default: 'success' },
    errorMessage: { type: String },
    
    // Timestamps
    createdAt: { type: Date, default: Date.now, index: true }
}, { 
    timestamps: false,
    capped: { size: 104857600, max: 100000 } // 100MB cap, max 100k documents (optional - remove in production)
});

// Compound indexes for common queries
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
AuditLogSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
AuditLogSchema.index({ category: 1, action: 1, createdAt: -1 });

// TTL index - auto-delete logs older than 90 days (adjust as needed)
// AuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.model('AuditLog', AuditLogSchema);