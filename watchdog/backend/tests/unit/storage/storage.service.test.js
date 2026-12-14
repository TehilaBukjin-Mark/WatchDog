const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs/promises');

const env = require('../../../src/config/env');

const {
    createStorageService,
    deleteFile,
} = require('../../../src/services-shared/storage.service');

const STORAGE_ID = '12345678-1234-1234-1234-123456789abc.pdf';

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

describe('Storage Service Delete Retry', () => {
    const originalDriver = env.storageDriver;
    const originalStoragePath = env.localStoragePath;

    const { before, after } = require('node:test');

    before(() => {
        env.storageDriver = 'local';
        env.localStoragePath = path.join(
            os.tmpdir(),
            'watchdog-retry-tests'
        );
    });

    after(() => {
        env.storageDriver = originalDriver;
        env.localStoragePath = originalStoragePath;
    });

    it('deletes a file without retrying on success', async (t) => {
        const unlinkMock = t.mock.method(
            fs,
            'unlink',
            async () => {}
        );

        await deleteFile(STORAGE_ID);

        assert.equal(unlinkMock.mock.callCount(), 1);
    });

    it('retries temporary deletion failures and succeeds', async (t) => {
        let attempts = 0;

        const unlinkMock = t.mock.method(
            fs,
            'unlink',
            async () => {
                attempts++;

                if (attempts < 3) {
                    throw new Error('Temporary storage failure');
                }
            }
        );

        await deleteFile(STORAGE_ID);

        assert.equal(unlinkMock.mock.callCount(), 3);
    });

    it('throws the original error after exhausting retries', async (t) => {
        const error = new Error('Persistent storage failure');

        const unlinkMock = t.mock.method(
            fs,
            'unlink',
            async () => {
                throw error;
            }
        );

        await assert.rejects(
            () => deleteFile(STORAGE_ID),
            (actualError) => actualError === error
        );

        assert.equal(unlinkMock.mock.callCount(), 3);
    });

    it('does not retry TypeError failures', async (t) => {
        const error = new TypeError('Invalid storage operation');

        const unlinkMock = t.mock.method(
            fs,
            'unlink',
            async () => {
                throw error;
            }
        );

        await assert.rejects(
            () => deleteFile(STORAGE_ID),
            (actualError) => actualError === error
        );

        assert.equal(unlinkMock.mock.callCount(), 1);
    });
});