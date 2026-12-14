const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const MIME_EXTENSIONS = Object.freeze({
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'application/pdf': '.pdf',
});

const STORAGE_ID_PATTERN =
    /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}\.(jpg|png|webp|pdf)$/;

function createLocalStorage(storagePath) {
    if (typeof storagePath !== 'string' || !storagePath.trim()) {
        throw new TypeError('Local storage path is required');
    }

    const rootPath = path.resolve(storagePath);

    function resolveFilePath(storageId) {
        if (
            typeof storageId !== 'string' ||
            !STORAGE_ID_PATTERN.test(storageId)
        ) {
            throw new TypeError('Invalid storage ID');
        }

        return path.join(rootPath, storageId);
    }

    async function uploadFile(file) {
        if (!file || !Buffer.isBuffer(file.buffer)) {
            throw new TypeError('Invalid file buffer');
        }

        if (!Object.hasOwn(MIME_EXTENSIONS, file.mimetype)) {
            throw new TypeError('Unsupported file type');
        }

        const extension = MIME_EXTENSIONS[file.mimetype];
        const storageId = `${randomUUID()}${extension}`;
        const absolutePath = resolveFilePath(storageId);

        await fs.mkdir(rootPath, {
            recursive: true,
            mode: 0o700,
        });

        const handle = await fs.open(absolutePath, 'wx', 0o600);

        try {
            try {
                await handle.writeFile(file.buffer);
            } finally {
                await handle.close();
            }
        } catch (error) {
            try {
                await fs.unlink(absolutePath);
            } catch (cleanupError) {
                if (cleanupError.code !== 'ENOENT') {
                    throw new AggregateError(
                        [error, cleanupError],
                        'File upload and cleanup failed'
                    );
                }
            }

            throw error;
        }

        return {
            storageId,
            filePath: storageId,
        };
    }

    async function readFile(storageId) {
        const absolutePath = resolveFilePath(storageId);

        return fs.readFile(absolutePath);
    }

    async function deleteFile(storageId) {
        const absolutePath = resolveFilePath(storageId);

        try {
            await fs.unlink(absolutePath);
        } catch (error) {
            if (error.code !== 'ENOENT') {
                throw error;
            }
        }
    }

    return {
        uploadFile,
        readFile,
        deleteFile,
    };
}

module.exports = { createLocalStorage };