const mongoose = require('mongoose');

const AssetSchema = new mongoose.Schema({
    filename: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    storageKey: { type: String, required: true }, // Azure blob name or local path
    storageUrl: { type: String }, // Public URL or local path
    storageMode: { type: String, enum: ['local', 'azure'], default: 'local' },
    category: { 
        type: String, 
        enum: ['image', 'document', 'video', 'archive', 'code', 'other'], 
        default: 'other' 
    },
    purpose: { type: String, default: 'general' }, // e.g., 'avatar', 'hackathon-banner', 'submission-asset'
    entityType: { type: String, enum: ['Hackathon', 'Submission', 'Team', 'User', null], default: null },
    entityId: { type: mongoose.Types.ObjectId, default: null },
    isPrivate: { type: Boolean, default: false },
    uploadedBy: { type: mongoose.Types.ObjectId, ref: 'User', required: true },
    uploadedAt: { type: Date, default: Date.now },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });

// Indexes for efficient queries
AssetSchema.index({ entityType: 1, entityId: 1 });
AssetSchema.index({ uploadedBy: 1 });
AssetSchema.index({ purpose: 1 });

// Virtual for file extension
AssetSchema.virtual('extension').get(function() {
    const parts = this.filename.split('.');
    return parts.length > 1 ? parts.pop().toLowerCase() : '';
});

// Virtual for human-readable size
AssetSchema.virtual('sizeFormatted').get(function() {
    const bytes = this.sizeBytes;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(1) + ' GB';
});

AssetSchema.set('toJSON', { virtuals: true });

module.exports = mongoose.model('Asset', AssetSchema);