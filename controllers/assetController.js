// controllers/assetController.js
const { validationResult } = require('express-validator');
const path = require('path');
const fs = require('fs').promises;
const Asset = require('../models/Asset');
const Hackathon = require('../models/Hackathon');
const Submission = require('../models/Submission');
const User = require('../models/User');
const { uploadsDir, getFileCategory, MAX_SIZES } = require('../config/storage');
const azureBlobService = require('../services/azureBlobService');

// Determine storage mode
const getStorageMode = () => {
    return process.env.STORAGE_MODE || 'local'; // 'local' or 'azure'
};

// Upload single file
exports.upload = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const { purpose, entityType, entityId } = req.body;
        const file = req.file;
        const category = getFileCategory(file.mimetype);

        let storageKey, storageUrl;
        const storageMode = getStorageMode();

        if (storageMode === 'azure' && azureBlobService.isAzureEnabled()) {
            // Upload to Azure Blob Storage
            const folder = purpose || 'general';
            const result = await azureBlobService.uploadToAzure(file, {
                folder,
                uploadedBy: req.user._id.toString()
            });
            storageKey = result.blobName;
            storageUrl = result.url;
        } else {
            // Local storage - file already saved by multer
            storageKey = path.relative(uploadsDir, file.path).replace(/\\/g, '/');
            storageUrl = `/uploads/${storageKey}`;
        }

        // Create asset record
        const asset = await Asset.create({
            filename: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            storageKey,
            storageUrl,
            storageMode,
            category,
            purpose: purpose || 'general',
            entityType: entityType || null,
            entityId: entityId || null,
            uploadedBy: req.user._id
        });

        res.status(201).json({ asset });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Upload multiple files
exports.uploadMultiple = async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ message: 'No files uploaded' });
        }

        const { purpose, entityType, entityId } = req.body;
        const storageMode = getStorageMode();
        const assets = [];

        for (const file of req.files) {
            const category = getFileCategory(file.mimetype);
            let storageKey, storageUrl;

            if (storageMode === 'azure' && azureBlobService.isAzureEnabled()) {
                const folder = purpose || 'general';
                const result = await azureBlobService.uploadToAzure(file, {
                    folder,
                    uploadedBy: req.user._id.toString()
                });
                storageKey = result.blobName;
                storageUrl = result.url;
            } else {
                storageKey = path.relative(uploadsDir, file.path).replace(/\\/g, '/');
                storageUrl = `/uploads/${storageKey}`;
            }

            const asset = await Asset.create({
                filename: file.originalname,
                mimeType: file.mimetype,
                sizeBytes: file.size,
                storageKey,
                storageUrl,
                storageMode,
                category,
                purpose: purpose || 'general',
                entityType: entityType || null,
                entityId: entityId || null,
                uploadedBy: req.user._id
            });

            assets.push(asset);
        }

        res.status(201).json({ assets, count: assets.length });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get asset by ID
exports.get = async (req, res) => {
    try {
        const { id } = req.params;

        const asset = await Asset.findById(id).populate('uploadedBy', 'name email');
        if (!asset) {
            return res.status(404).json({ message: 'Asset not found' });
        }

        // For Azure private files, generate SAS URL
        if (asset.storageMode === 'azure' && asset.isPrivate) {
            const sasUrl = await azureBlobService.getSasUrl(asset.storageKey);
            asset.storageUrl = sasUrl;
        }

        res.json({ asset });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Download/stream asset
exports.download = async (req, res) => {
    try {
        const { id } = req.params;

        const asset = await Asset.findById(id);
        if (!asset) {
            return res.status(404).json({ message: 'Asset not found' });
        }

        if (asset.storageMode === 'azure') {
            // Redirect to SAS URL for Azure
            const sasUrl = await azureBlobService.getSasUrl(asset.storageKey);
            return res.redirect(sasUrl);
        } else {
            // Local file - stream it
            const filePath = path.join(uploadsDir, asset.storageKey);
            
            try {
                await fs.access(filePath);
            } catch {
                return res.status(404).json({ message: 'File not found on disk' });
            }

            res.setHeader('Content-Type', asset.mimeType);
            res.setHeader('Content-Disposition', `attachment; filename="${asset.filename}"`);
            res.setHeader('Content-Length', asset.sizeBytes);

            const fileStream = require('fs').createReadStream(filePath);
            fileStream.pipe(res);
        }
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Delete asset
exports.delete = async (req, res) => {
    try {
        const { id } = req.params;

        const asset = await Asset.findById(id);
        if (!asset) {
            return res.status(404).json({ message: 'Asset not found' });
        }

        // Check permission
        const isOwner = asset.uploadedBy.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOwner && !isAdmin) {
            return res.status(403).json({ message: 'You can only delete your own assets' });
        }

        // Delete from storage
        if (asset.storageMode === 'azure') {
            await azureBlobService.deleteFromAzure(asset.storageKey);
        } else {
            const filePath = path.join(uploadsDir, asset.storageKey);
            try {
                await fs.unlink(filePath);
            } catch (err) {
                console.error('Failed to delete local file:', err.message);
            }
        }

        // Delete record
        await Asset.findByIdAndDelete(id);

        res.json({ message: 'Asset deleted successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List assets for an entity
exports.listByEntity = async (req, res) => {
    try {
        const { entityType, entityId } = req.params;

        const assets = await Asset.find({ entityType, entityId })
            .populate('uploadedBy', 'name email')
            .sort({ uploadedAt: -1 });

        res.json({ assets });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// List my uploaded assets
exports.myAssets = async (req, res) => {
    try {
        const { page = 1, limit = 20, purpose, category } = req.query;

        const filter = { uploadedBy: req.user._id };
        if (purpose) filter.purpose = purpose;
        if (category) filter.category = category;

        const assets = await Asset.find(filter)
            .sort({ uploadedAt: -1 })
            .skip((page - 1) * limit)
            .limit(parseInt(limit));

        const total = await Asset.countDocuments(filter);

        res.json({
            assets,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / limit)
            }
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Upload hackathon banner
exports.uploadHackathonBanner = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const { hackathonId } = req.params;

        const hackathon = await Hackathon.findById(hackathonId);
        if (!hackathon) {
            return res.status(404).json({ message: 'Hackathon not found' });
        }

        // Check permission
        const isOrganizer = hackathon.organizerId.toString() === req.user._id.toString();
        const isAdmin = req.user.role === 'admin';
        if (!isOrganizer && !isAdmin) {
            return res.status(403).json({ message: 'Only organizer can upload banner' });
        }

        const file = req.file;
        const storageMode = getStorageMode();
        let storageKey, storageUrl;

        if (storageMode === 'azure' && azureBlobService.isAzureEnabled()) {
            const result = await azureBlobService.uploadToAzure(file, {
                folder: 'hackathon-banners',
                uploadedBy: req.user._id.toString()
            });
            storageKey = result.blobName;
            storageUrl = result.url;
        } else {
            storageKey = path.relative(uploadsDir, file.path).replace(/\\/g, '/');
            storageUrl = `/uploads/${storageKey}`;
        }

        // Delete old banner if exists
        if (hackathon.bannerAssetId) {
            const oldAsset = await Asset.findById(hackathon.bannerAssetId);
            if (oldAsset) {
                if (oldAsset.storageMode === 'azure') {
                    await azureBlobService.deleteFromAzure(oldAsset.storageKey);
                } else {
                    try {
                        await fs.unlink(path.join(uploadsDir, oldAsset.storageKey));
                    } catch {}
                }
                await Asset.findByIdAndDelete(oldAsset._id);
            }
        }

        // Create new asset
        const asset = await Asset.create({
            filename: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            storageKey,
            storageUrl,
            storageMode,
            category: 'image',
            purpose: 'hackathon-banner',
            entityType: 'Hackathon',
            entityId: hackathonId,
            uploadedBy: req.user._id
        });

        // Update hackathon
        hackathon.bannerAssetId = asset._id;
        await hackathon.save();

        res.json({ asset, message: 'Banner uploaded successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Upload submission assets
exports.uploadSubmissionAssets = async (req, res) => {
    try {
        if (!req.files || req.files.length === 0) {
            return res.status(400).json({ message: 'No files uploaded' });
        }

        const { submissionId } = req.params;

        const submission = await Submission.findById(submissionId).populate('teamId');
        if (!submission) {
            return res.status(404).json({ message: 'Submission not found' });
        }

        // Check permission (team member or admin)
        const isTeamMember = submission.teamId.members.some(
            m => m.userId.toString() === req.user._id.toString()
        );
        const isAdmin = req.user.role === 'admin';
        if (!isTeamMember && !isAdmin) {
            return res.status(403).json({ message: 'Only team members can upload submission assets' });
        }

        const storageMode = getStorageMode();
        const assets = [];

        for (const file of req.files) {
            const category = getFileCategory(file.mimetype);
            let storageKey, storageUrl;

            if (storageMode === 'azure' && azureBlobService.isAzureEnabled()) {
                const result = await azureBlobService.uploadToAzure(file, {
                    folder: 'submission-assets',
                    uploadedBy: req.user._id.toString()
                });
                storageKey = result.blobName;
                storageUrl = result.url;
            } else {
                storageKey = path.relative(uploadsDir, file.path).replace(/\\/g, '/');
                storageUrl = `/uploads/${storageKey}`;
            }

            const asset = await Asset.create({
                filename: file.originalname,
                mimeType: file.mimetype,
                sizeBytes: file.size,
                storageKey,
                storageUrl,
                storageMode,
                category,
                purpose: 'submission-asset',
                entityType: 'Submission',
                entityId: submissionId,
                uploadedBy: req.user._id
            });

            assets.push(asset);
        }

        // Add to submission assets array
        submission.assets.push(...assets.map(a => a._id));
        await submission.save();

        res.status(201).json({ assets, count: assets.length });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Upload user avatar
exports.uploadAvatar = async (req, res) => {
    try {
        if (!req.file) {
            return res.status(400).json({ message: 'No file uploaded' });
        }

        const file = req.file;
        const storageMode = getStorageMode();
        let storageKey, storageUrl;

        if (storageMode === 'azure' && azureBlobService.isAzureEnabled()) {
            const result = await azureBlobService.uploadToAzure(file, {
                folder: 'avatars',
                uploadedBy: req.user._id.toString()
            });
            storageKey = result.blobName;
            storageUrl = result.url;
        } else {
            storageKey = path.relative(uploadsDir, file.path).replace(/\\/g, '/');
            storageUrl = `/uploads/${storageKey}`;
        }

        // Delete old avatar if exists
        const user = await User.findById(req.user._id);
        if (user.avatarAssetId) {
            const oldAsset = await Asset.findById(user.avatarAssetId);
            if (oldAsset) {
                if (oldAsset.storageMode === 'azure') {
                    await azureBlobService.deleteFromAzure(oldAsset.storageKey);
                } else {
                    try {
                        await fs.unlink(path.join(uploadsDir, oldAsset.storageKey));
                    } catch {}
                }
                await Asset.findByIdAndDelete(oldAsset._id);
            }
        }

        // Create new asset
        const asset = await Asset.create({
            filename: file.originalname,
            mimeType: file.mimetype,
            sizeBytes: file.size,
            storageKey,
            storageUrl,
            storageMode,
            category: 'image',
            purpose: 'avatar',
            entityType: 'User',
            entityId: req.user._id,
            uploadedBy: req.user._id
        });

        // Update user
        user.avatarAssetId = asset._id;
        user.avatar = storageUrl;
        await user.save();

        res.json({ asset, message: 'Avatar uploaded successfully' });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Get SAS URL for direct Azure upload (client-side upload)
exports.getPresignedUrl = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        if (!azureBlobService.isAzureEnabled()) {
            return res.status(400).json({ message: 'Azure Blob Storage is not configured' });
        }

        const { filename, contentType, purpose } = req.body;

        const folder = purpose || 'uploads';
        const { uploadUrl, blobName, blobUrl } = await azureBlobService.getUploadSasUrl(
            filename, 
            contentType, 
            folder
        );

        res.json({ 
            uploadUrl, 
            blobName, 
            blobUrl,
            expiresIn: 300 // 5 minutes
        });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};

// Confirm direct upload (after client uploads to Azure)
exports.confirmUpload = async (req, res) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) return res.status(400).json({ errors: errors.array() });

        const { blobName, filename, mimeType, sizeBytes, purpose, entityType, entityId } = req.body;

        // Verify the blob exists in Azure
        if (azureBlobService.isAzureEnabled()) {
            const exists = await azureBlobService.blobExists(blobName);
            if (!exists) {
                return res.status(400).json({ message: 'Blob not found in Azure storage' });
            }
        }

        const blobUrl = azureBlobService.getBlobUrl(blobName);

        const asset = await Asset.create({
            filename,
            mimeType,
            sizeBytes,
            storageKey: blobName,
            storageUrl: blobUrl,
            storageMode: 'azure',
            category: getFileCategory(mimeType),
            purpose: purpose || 'general',
            entityType: entityType || null,
            entityId: entityId || null,
            uploadedBy: req.user._id
        });

        res.status(201).json({ asset });
    } catch (err) {
        res.status(500).json({ message: err.message });
    }
};
