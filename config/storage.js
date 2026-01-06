// config/storage.js
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Ensure uploads directory exists
const uploadsDir = path.join(__dirname, '..', 'uploads');
if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
}

// File type validation
const ALLOWED_TYPES = {
    image: ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml'],
    document: ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/markdown'],
    video: ['video/mp4', 'video/webm', 'video/quicktime'],
    archive: ['application/zip', 'application/x-rar-compressed', 'application/gzip', 'application/x-tar'],
    code: ['text/javascript', 'application/json', 'text/html', 'text/css', 'text/x-python', 'application/x-python-code']
};

const ALL_ALLOWED_TYPES = Object.values(ALLOWED_TYPES).flat();

// Max file sizes in bytes
const MAX_SIZES = {
    image: 5 * 1024 * 1024,      // 5MB
    document: 10 * 1024 * 1024,   // 10MB
    video: 100 * 1024 * 1024,     // 100MB
    archive: 50 * 1024 * 1024,    // 50MB
    code: 5 * 1024 * 1024,        // 5MB
    default: 10 * 1024 * 1024     // 10MB
};

// Get file category
const getFileCategory = (mimeType) => {
    for (const [category, types] of Object.entries(ALLOWED_TYPES)) {
        if (types.includes(mimeType)) return category;
    }
    return 'other';
};

// Generate unique filename
const generateFilename = (originalName) => {
    const ext = path.extname(originalName);
    const hash = crypto.randomBytes(16).toString('hex');
    const timestamp = Date.now();
    return `${timestamp}-${hash}${ext}`;
};

// Local storage configuration
const localStorage = multer.diskStorage({
    destination: (req, file, cb) => {
        // Organize by date
        const date = new Date();
        const folder = `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}`;
        const destPath = path.join(uploadsDir, folder);
        
        if (!fs.existsSync(destPath)) {
            fs.mkdirSync(destPath, { recursive: true });
        }
        
        cb(null, destPath);
    },
    filename: (req, file, cb) => {
        cb(null, generateFilename(file.originalname));
    }
});

// Memory storage for Azure uploads (needs buffer)
const memoryStorage = multer.memoryStorage();

// File filter
const fileFilter = (req, file, cb) => {
    if (ALL_ALLOWED_TYPES.includes(file.mimetype)) {
        cb(null, true);
    } else {
        cb(new Error(`File type ${file.mimetype} is not allowed`), false);
    }
};

// Get current storage mode from env
const getStorageMode = () => process.env.STORAGE_MODE || 'local';

// Create multer instances
const createUploader = (options = {}) => {
    // Use memory storage for Azure (needs buffer), disk storage for local
    const storageMode = getStorageMode();
    const storage = storageMode === 'azure' ? memoryStorage : localStorage;
    
    return multer({
        storage,
        fileFilter,
        limits: {
            fileSize: options.maxSize || MAX_SIZES.default,
            files: options.maxFiles || 5
        }
    });
};

// Lazy-loaded uploaders - created on first use to ensure STORAGE_MODE is loaded
let _imageUploader, _documentUploader, _videoUploader, _generalUploader;

const imageUploader = {
    single: (field) => (req, res, next) => {
        if (!_imageUploader) _imageUploader = createUploader({ maxSize: MAX_SIZES.image, maxFiles: 10 });
        return _imageUploader.single(field)(req, res, next);
    },
    array: (field, max) => (req, res, next) => {
        if (!_imageUploader) _imageUploader = createUploader({ maxSize: MAX_SIZES.image, maxFiles: 10 });
        return _imageUploader.array(field, max)(req, res, next);
    }
};

const documentUploader = {
    single: (field) => (req, res, next) => {
        if (!_documentUploader) _documentUploader = createUploader({ maxSize: MAX_SIZES.document, maxFiles: 5 });
        return _documentUploader.single(field)(req, res, next);
    },
    array: (field, max) => (req, res, next) => {
        if (!_documentUploader) _documentUploader = createUploader({ maxSize: MAX_SIZES.document, maxFiles: 5 });
        return _documentUploader.array(field, max)(req, res, next);
    }
};

const videoUploader = {
    single: (field) => (req, res, next) => {
        if (!_videoUploader) _videoUploader = createUploader({ maxSize: MAX_SIZES.video, maxFiles: 2 });
        return _videoUploader.single(field)(req, res, next);
    },
    array: (field, max) => (req, res, next) => {
        if (!_videoUploader) _videoUploader = createUploader({ maxSize: MAX_SIZES.video, maxFiles: 2 });
        return _videoUploader.array(field, max)(req, res, next);
    }
};

const generalUploader = {
    single: (field) => (req, res, next) => {
        if (!_generalUploader) _generalUploader = createUploader({ maxSize: MAX_SIZES.default, maxFiles: 10 });
        return _generalUploader.single(field)(req, res, next);
    },
    array: (field, max) => (req, res, next) => {
        if (!_generalUploader) _generalUploader = createUploader({ maxSize: MAX_SIZES.default, maxFiles: 10 });
        return _generalUploader.array(field, max)(req, res, next);
    }
};

module.exports = {
    ALLOWED_TYPES,
    ALL_ALLOWED_TYPES,
    MAX_SIZES,
    getFileCategory,
    generateFilename,
    uploadsDir,
    imageUploader,
    documentUploader,
    videoUploader,
    generalUploader,
    createUploader
};
