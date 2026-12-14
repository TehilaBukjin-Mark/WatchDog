const { setTimeout: delay } = require('node:timers/promises');
const env = require('../config/env');

const {
    createLocalStorage,
} = require('./storage/local.storage');

const {
    createCloudinaryStorage,
} = require('./storage/cloudinary.storage');

const MAX_DELETE_ATTEMPTS = 3;
const DELETE_RETRY_DELAY_MS = 200;

function createStorageService(config = env) {
    switch (config.storageDriver) {
        case 'local':
            return createLocalStorage(config.localStoragePath);

        case 'cloudinary':
            return createCloudinaryStorage({
                cloudName: config.cloudinaryCloudName,
                apiKey: config.cloudinaryApiKey,
                apiSecret: config.cloudinaryApiSecret,
            });

        default:
            throw new Error('Unsupported storage driver');
    }
}

let storage;

function getStorage() {
    if (!storage) {
        storage = createStorageService();
    }

    return storage;
}

async function uploadFile(file) {
    return getStorage().uploadFile(file);
}

async function readFile(storageId) {
    return getStorage().readFile(storageId);
}

async function deleteFile(storageId) {
    const provider = getStorage();

    for (
        let attempt = 1;
        attempt <= MAX_DELETE_ATTEMPTS;
        attempt++
    ) {
        try {
            return await provider.deleteFile(storageId);
        } catch (error) {
            if (
                error instanceof TypeError ||
                attempt === MAX_DELETE_ATTEMPTS
            ) {
                throw error;
            }

            // Retry failed deletions with exponential backoff.
            await delay(
                DELETE_RETRY_DELAY_MS * 2 ** (attempt - 1)
            );
        }
    }
}

module.exports = {
    createStorageService,
    uploadFile,
    readFile,
    deleteFile,
};