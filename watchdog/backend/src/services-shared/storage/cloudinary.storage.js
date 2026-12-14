const { randomUUID } = require('node:crypto');
const { v2: cloudinary } = require('cloudinary');

const {
    ALLOWED_MIME_TYPES,
} = require('../../constants/product.constants');

const MIME_EXTENSIONS = Object.freeze({
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'application/pdf': '.pdf',
});

const STORAGE_ID_PATTERN =
    /^watchdog\/(?:image\/[a-f0-9-]{36}|raw\/[a-f0-9-]{36}\.(?:jpg|png|webp|pdf))$/;

function createCloudinaryStorage(config, client = cloudinary) {
    const { cloudName, apiKey, apiSecret } = config;

    if (!cloudName || !apiKey || !apiSecret) {
        throw new TypeError('Cloudinary credentials are required');
    }

    client.config({
        cloud_name: cloudName,
        api_key: apiKey,
        api_secret: apiSecret,
        secure: true,
    });

    function getResourceType(storageId) {
        if (
            typeof storageId !== 'string' ||
            !STORAGE_ID_PATTERN.test(storageId)
        ) {
            throw new TypeError('Invalid storage ID');
        }

        return storageId.startsWith('watchdog/raw/')
            ? 'raw'
            : 'image';
    }

    async function uploadFile(file) {
        if (!file || !Buffer.isBuffer(file.buffer)) {
            throw new TypeError('Invalid file buffer');
        }

        if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            throw new TypeError('Unsupported file type');
        }

        const extension = MIME_EXTENSIONS[file.mimetype];

        // Store original files without image processing.
        const resourceType = 'raw';

        const storageId =
            `watchdog/${resourceType}/${randomUUID()}${extension}`;

        await new Promise((resolve, reject) => {
            const stream = client.uploader.upload_stream(
                {
                    public_id: storageId,
                    resource_type: resourceType,
                    type: 'authenticated',
                    overwrite: false,
                },
                (error, result) => {
                    if (error) {
                        reject(error);
                        return;
                    }

                    resolve(result);
                }
            );

            stream.on('error', reject);
            stream.end(file.buffer);
        });

        return {
            storageId,
            filePath: storageId,
        };
    }

    async function readFile(storageId) {
        const resourceType = getResourceType(storageId);

        const url = client.utils.private_download_url(
            storageId,
            '',
            {
                resource_type: resourceType,
                type: 'authenticated',
                expires_at: Math.floor(Date.now() / 1000) + 60,
            }
        );

        const response = await fetch(url, {
            signal: AbortSignal.timeout(15000),
        });

        if (!response.ok) {
            throw new Error('Failed to read stored file');
        }

        return Buffer.from(await response.arrayBuffer());
    }

    async function deleteFile(storageId) {
        const resourceType = getResourceType(storageId);

        const result = await client.uploader.destroy(
            storageId,
            {
                resource_type: resourceType,
                type: 'authenticated',
                invalidate: true,
            }
        );

        if (!['ok', 'not found'].includes(result.result)) {
            throw new Error('Failed to delete stored file');
        }
    }

    return {
        uploadFile,
        readFile,
        deleteFile,
    };
}

module.exports = { createCloudinaryStorage };