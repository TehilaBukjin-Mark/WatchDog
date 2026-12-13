const env = require('../config/env');

const {
    createLocalStorage,
} = require('./storage/local.storage');

const {
    createCloudinaryStorage,
} = require('./storage/cloudinary.storage');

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
    return getStorage().deleteFile(storageId);
}

module.exports = {
    createStorageService,
    uploadFile,
    readFile,
    deleteFile,
};