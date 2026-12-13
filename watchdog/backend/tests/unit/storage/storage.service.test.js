const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');

const {
    createStorageService,
} = require('../../../src/services-shared/storage.service');

describe('Storage Service', () => {
    it('creates a local storage provider', () => {
        const storage = createStorageService({
            storageDriver: 'local',
            localStoragePath: path.join(os.tmpdir(), 'watchdog-storage'),
        });

        assert.equal(typeof storage.uploadFile, 'function');
        assert.equal(typeof storage.readFile, 'function');
        assert.equal(typeof storage.deleteFile, 'function');
    });

    it('creates a Cloudinary storage provider', () => {
        const storage = createStorageService({
            storageDriver: 'cloudinary',
            cloudinaryCloudName: 'test-cloud',
            cloudinaryApiKey: 'test-key',
            cloudinaryApiSecret: 'test-secret',
        });

        assert.equal(typeof storage.uploadFile, 'function');
        assert.equal(typeof storage.readFile, 'function');
        assert.equal(typeof storage.deleteFile, 'function');
    });

    it('rejects unsupported storage drivers', () => {
        assert.throws(
            () => createStorageService({
                storageDriver: 'unsupported',
            }),
            /Unsupported storage driver/
        );
    });

    it('rejects missing provider configuration', () => {
        assert.throws(
            () => createStorageService({
                storageDriver: 'local',
            }),
            /Local storage path is required/
        );

        assert.throws(
            () => createStorageService({
                storageDriver: 'cloudinary',
            }),
            /Cloudinary credentials are required/
        );
    });
});