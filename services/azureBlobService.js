// services/azureBlobService.js
const { BlobServiceClient, StorageSharedKeyCredential, generateBlobSASQueryParameters, BlobSASPermissions } = require('@azure/storage-blob');
const crypto = require('crypto');
const path = require('path');

let blobServiceClient = null;
let containerClient = null;

const initAzureBlob = () => {
    const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;
    const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME;
    const accountKey = process.env.AZURE_STORAGE_ACCOUNT_KEY;
    const containerName = process.env.AZURE_STORAGE_CONTAINER_NAME || 'hackathon-judge-assets';

    if (connectionString) {
        // Use connection string (recommended for development)
        blobServiceClient = BlobServiceClient.fromConnectionString(connectionString);
    } else if (accountName && accountKey) {
        // Use account name and key
        const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);
        blobServiceClient = new BlobServiceClient(
            `https://${accountName}.blob.core.windows.net`,
            sharedKeyCredential
        );
    } else {
        return false;
    }

    containerClient = blobServiceClient.getContainerClient(containerName);
    return true;
};

const isAzureEnabled = () => {
    if (blobServiceClient !== null) return true;
    return initAzureBlob();
};

const getContainerName = () => process.env.AZURE_STORAGE_CONTAINER_NAME || 'hackathon-judge-assets';

// Ensure container exists
const ensureContainer = async () => {
    if (!containerClient) {
        if (!initAzureBlob()) {
            throw new Error('Azure Blob Storage is not configured');
        }
    }
    await containerClient.createIfNotExists({ access: 'blob' }); // 'blob' for public read access to blobs
};

// Generate blob name (path in container)
const generateBlobName = (originalName, folder = 'uploads') => {
    const ext = path.extname(originalName);
    const hash = crypto.randomBytes(16).toString('hex');
    const date = new Date();
    const dateFolder = `${date.getFullYear()}/${String(date.getMonth() + 1).padStart(2, '0')}`;
    return `${folder}/${dateFolder}/${hash}${ext}`;
};

// Upload file to Azure Blob Storage
const uploadToAzure = async (file, options = {}) => {
    await ensureContainer();

    const blobName = options.blobName || generateBlobName(file.originalname, options.folder);
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);

    // Upload with metadata
    await blockBlobClient.uploadData(file.buffer, {
        blobHTTPHeaders: {
            blobContentType: file.mimetype
        },
        metadata: {
            originalName: encodeURIComponent(file.originalname),
            uploadedBy: options.uploadedBy || 'unknown',
            ...options.metadata
        }
    });

    return {
        blobName,
        container: getContainerName(),
        url: blockBlobClient.url
    };
};

// Delete file from Azure Blob Storage
const deleteFromAzure = async (blobName) => {
    await ensureContainer();

    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    await blockBlobClient.deleteIfExists();
    return true;
};

// Get blob URL (public if container allows)
const getBlobUrl = (blobName) => {
    if (!containerClient) {
        if (!initAzureBlob()) {
            throw new Error('Azure Blob Storage is not configured');
        }
    }
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    return blockBlobClient.url;
};

// Generate SAS URL for private/time-limited access
const getSasUrl = async (blobName, expiresInMinutes = 60) => {
    const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME;
    const accountKey = process.env.AZURE_STORAGE_ACCOUNT_KEY;

    if (!accountName || !accountKey) {
        throw new Error('Azure Storage account credentials required for SAS URL generation');
    }

    const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);
    
    const startsOn = new Date();
    const expiresOn = new Date(startsOn.getTime() + expiresInMinutes * 60 * 1000);

    const sasToken = generateBlobSASQueryParameters({
        containerName: getContainerName(),
        blobName,
        permissions: BlobSASPermissions.parse('r'), // Read only
        startsOn,
        expiresOn
    }, sharedKeyCredential).toString();

    return `${getBlobUrl(blobName)}?${sasToken}`;
};

// Generate SAS URL for direct upload (client-side upload)
const getUploadSasUrl = async (filename, contentType, folder = 'uploads', expiresInMinutes = 5) => {
    const accountName = process.env.AZURE_STORAGE_ACCOUNT_NAME;
    const accountKey = process.env.AZURE_STORAGE_ACCOUNT_KEY;

    if (!accountName || !accountKey) {
        throw new Error('Azure Storage account credentials required for SAS URL generation');
    }

    await ensureContainer();

    const blobName = generateBlobName(filename, folder);
    const sharedKeyCredential = new StorageSharedKeyCredential(accountName, accountKey);
    
    const startsOn = new Date();
    const expiresOn = new Date(startsOn.getTime() + expiresInMinutes * 60 * 1000);

    const sasToken = generateBlobSASQueryParameters({
        containerName: getContainerName(),
        blobName,
        permissions: BlobSASPermissions.parse('cw'), // Create and write
        startsOn,
        expiresOn,
        contentType
    }, sharedKeyCredential).toString();

    const blockBlobClient = containerClient.getBlockBlobClient(blobName);

    return {
        uploadUrl: `${blockBlobClient.url}?${sasToken}`,
        blobName,
        blobUrl: blockBlobClient.url
    };
};

// Download blob as buffer
const downloadBlob = async (blobName) => {
    await ensureContainer();

    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    const downloadResponse = await blockBlobClient.download(0);
    
    const chunks = [];
    for await (const chunk of downloadResponse.readableStreamBody) {
        chunks.push(chunk);
    }
    
    return Buffer.concat(chunks);
};

// Check if blob exists
const blobExists = async (blobName) => {
    await ensureContainer();
    const blockBlobClient = containerClient.getBlockBlobClient(blobName);
    return await blockBlobClient.exists();
};

module.exports = {
    initAzureBlob,
    isAzureEnabled,
    ensureContainer,
    uploadToAzure,
    deleteFromAzure,
    getBlobUrl,
    getSasUrl,
    getUploadSasUrl,
    downloadBlob,
    blobExists,
    generateBlobName
};
