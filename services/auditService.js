// services/auditService.js
const AuditLog = require('../models/AuditLog');

// Action constants for consistency
const ACTIONS = {
    // Auth
    USER_REGISTERED: 'user_registered',
    USER_LOGIN: 'user_login',
    USER_LOGIN_FAILED: 'user_login_failed',
    USER_LOGOUT: 'user_logout',
    PASSWORD_RESET_REQUESTED: 'password_reset_requested',
    PASSWORD_RESET_COMPLETED: 'password_reset_completed',
    PASSWORD_CHANGED: 'password_changed',
    
    // User
    USER_UPDATED: 'user_updated',
    USER_DELETED: 'user_deleted',
    USER_ROLE_CHANGED: 'user_role_changed',
    USER_DEACTIVATED: 'user_deactivated',
    USER_ACTIVATED: 'user_activated',
    AVATAR_UPLOADED: 'avatar_uploaded',
    
    // Hackathon
    HACKATHON_CREATED: 'hackathon_created',
    HACKATHON_UPDATED: 'hackathon_updated',
    HACKATHON_DELETED: 'hackathon_deleted',
    HACKATHON_STATUS_CHANGED: 'hackathon_status_changed',
    HACKATHON_PUBLISHED: 'hackathon_published',
    JUDGE_ASSIGNED: 'judge_assigned',
    JUDGE_REMOVED: 'judge_removed',
    
    // Team
    TEAM_CREATED: 'team_created',
    TEAM_UPDATED: 'team_updated',
    TEAM_DELETED: 'team_deleted',
    TEAM_MEMBER_ADDED: 'team_member_added',
    TEAM_MEMBER_REMOVED: 'team_member_removed',
    TEAM_MEMBER_LEFT: 'team_member_left',
    JOIN_REQUEST_CREATED: 'join_request_created',
    JOIN_REQUEST_APPROVED: 'join_request_approved',
    JOIN_REQUEST_REJECTED: 'join_request_rejected',
    
    // Submission
    SUBMISSION_CREATED: 'submission_created',
    SUBMISSION_UPDATED: 'submission_updated',
    SUBMISSION_FINALIZED: 'submission_finalized',
    SUBMISSION_DELETED: 'submission_deleted',
    
    // Evaluation
    EVALUATION_CREATED: 'evaluation_created',
    EVALUATION_UPDATED: 'evaluation_updated',
    EVALUATION_SUBMITTED: 'evaluation_submitted',
    EVALUATION_LOCKED: 'evaluation_locked',
    EVALUATION_DELETED: 'evaluation_deleted',
    CRITERIA_UPDATED: 'criteria_updated',
    
    // Asset
    ASSET_UPLOADED: 'asset_uploaded',
    ASSET_DELETED: 'asset_deleted',
    
    // System
    SYSTEM_ERROR: 'system_error',
    API_ERROR: 'api_error',
    RATE_LIMIT_EXCEEDED: 'rate_limit_exceeded'
};

// Category mapping
const ACTION_CATEGORIES = {
    user_registered: 'auth',
    user_login: 'auth',
    user_login_failed: 'auth',
    user_logout: 'auth',
    password_reset_requested: 'auth',
    password_reset_completed: 'auth',
    password_changed: 'auth',
    
    user_updated: 'user',
    user_deleted: 'user',
    user_role_changed: 'user',
    user_deactivated: 'user',
    user_activated: 'user',
    avatar_uploaded: 'user',
    
    hackathon_created: 'hackathon',
    hackathon_updated: 'hackathon',
    hackathon_deleted: 'hackathon',
    hackathon_status_changed: 'hackathon',
    hackathon_published: 'hackathon',
    judge_assigned: 'hackathon',
    judge_removed: 'hackathon',
    
    team_created: 'team',
    team_updated: 'team',
    team_deleted: 'team',
    team_member_added: 'team',
    team_member_removed: 'team',
    team_member_left: 'team',
    join_request_created: 'team',
    join_request_approved: 'team',
    join_request_rejected: 'team',
    
    submission_created: 'submission',
    submission_updated: 'submission',
    submission_finalized: 'submission',
    submission_deleted: 'submission',
    
    evaluation_created: 'evaluation',
    evaluation_updated: 'evaluation',
    evaluation_submitted: 'evaluation',
    evaluation_locked: 'evaluation',
    evaluation_deleted: 'evaluation',
    criteria_updated: 'evaluation',
    
    asset_uploaded: 'asset',
    asset_deleted: 'asset',
    
    system_error: 'system',
    api_error: 'system',
    rate_limit_exceeded: 'system'
};

/**
 * Log an audit event
 * @param {Object} options - Audit options
 * @param {string} options.action - Action performed (use ACTIONS constants)
 * @param {Object} options.actor - User performing the action
 * @param {string} options.entityType - Type of entity (Hackathon, Team, etc.)
 * @param {string} options.entityId - ID of the entity
 * @param {string} options.entityName - Name/title of entity for readability
 * @param {string} options.description - Human-readable description
 * @param {Object} options.payload - Additional data (before/after/changes/metadata)
 * @param {Object} options.request - Express request object
 * @param {string} options.status - success, failure, or warning
 * @param {string} options.errorMessage - Error message if status is failure
 */
const log = async (options) => {
    try {
        const {
            action,
            actor,
            entityType,
            entityId,
            entityName,
            description,
            payload = {},
            request,
            status = 'success',
            errorMessage
        } = options;

        const category = ACTION_CATEGORIES[action] || 'system';

        const auditEntry = {
            action,
            category,
            status,
            errorMessage,
            description,
            entityType,
            entityId,
            entityName,
            payload: {
                before: payload.before,
                after: payload.after,
                changes: payload.changes,
                metadata: payload.metadata
            }
        };

        // Actor info
        if (actor) {
            auditEntry.actorId = actor._id || actor.id;
            auditEntry.actorEmail = actor.email;
            auditEntry.actorRole = actor.role;
        }

        // Request context
        if (request) {
            auditEntry.request = {
                ip: request.ip || request.connection?.remoteAddress,
                userAgent: request.get?.('User-Agent') || request.headers?.['user-agent'],
                method: request.method,
                path: request.originalUrl || request.path
            };
        }

        // Save asynchronously (don't block the request)
        await AuditLog.create(auditEntry);

        return true;
    } catch (err) {
        // Don't let audit failures break the app
        console.error('[AuditLog] Failed to create audit entry:', err.message);
        return false;
    }
};

/**
 * Helper to calculate changes between two objects
 */
const getChanges = (before, after, fields = []) => {
    const changes = {};
    const fieldsToCheck = fields.length > 0 ? fields : Object.keys(after);
    
    for (const field of fieldsToCheck) {
        const beforeVal = before?.[field];
        const afterVal = after?.[field];
        
        if (JSON.stringify(beforeVal) !== JSON.stringify(afterVal)) {
            changes[field] = { from: beforeVal, to: afterVal };
        }
    }
    
    return Object.keys(changes).length > 0 ? changes : null;
};

/**
 * Create audit middleware for specific routes
 */
const createMiddleware = (action, options = {}) => {
    return async (req, res, next) => {
        // Store original json method
        const originalJson = res.json.bind(res);
        
        // Override json to intercept response
        res.json = async function(data) {
            // Log after response is determined
            const status = res.statusCode >= 400 ? 'failure' : 'success';
            
            await log({
                action,
                actor: req.user,
                entityType: options.entityType,
                entityId: req.params[options.entityIdParam] || data?.[options.entityIdField]?._id,
                entityName: data?.[options.entityIdField]?.title || data?.[options.entityIdField]?.name,
                description: options.description,
                payload: { metadata: options.getMetadata?.(req, data) },
                request: req,
                status,
                errorMessage: status === 'failure' ? data?.message : undefined
            });
            
            return originalJson(data);
        };
        
        next();
    };
};

module.exports = {
    ACTIONS,
    ACTION_CATEGORIES,
    log,
    getChanges,
    createMiddleware
};
