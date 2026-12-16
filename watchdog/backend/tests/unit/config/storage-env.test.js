const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const envPath = require.resolve('../../../src/config/env');

const storageEnvKeys = [
    'STORAGE_DRIVER',
    'LOCAL_STORAGE_PATH',
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
];

const originalEnv = Object.fromEntries(
    storageEnvKeys.map(key => [key, process.env[key]])
);

function loadEnv(overrides = {}) {
    for (const key of storageEnvKeys) {
        process.env[key] = overrides[key] ?? '';
    }

    delete require.cache[envPath];

    return require(envPath);
}

describe('Storage Environment Configuration', () => {
    afterEach(() => {
        for (const key of storageEnvKeys) {
            if (originalEnv[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = originalEnv[key];
            }
        }

        delete require.cache[envPath];
    });

    it('defaults to local storage', () => {
        const env = loadEnv();

        assert.equal(env.storageDriver, 'local');
    });

    it('supports Cloudinary storage configuration', () => {
        const env = loadEnv({
            STORAGE_DRIVER: 'cloudinary',
            CLOUDINARY_CLOUD_NAME: 'test-cloud',
            CLOUDINARY_API_KEY: 'test-key',
            CLOUDINARY_API_SECRET: 'test-secret',
        });

        assert.equal(env.storageDriver, 'cloudinary');
    });

    it('uses the default local storage directory', () => {
        const env = loadEnv();

        const expectedPath = path.resolve(
            __dirname,
            '../../../uploads'
        );

        assert.equal(env.localStoragePath, expectedPath);
    });

    it('supports a custom absolute storage path', () => {
        const customPath = path.resolve('custom-uploads');

        const env = loadEnv({
            LOCAL_STORAGE_PATH: customPath,
        });

        assert.equal(env.localStoragePath, customPath);
    });

    it('resolves relative storage paths to absolute paths', () => {
        const env = loadEnv({
            LOCAL_STORAGE_PATH: 'custom-uploads',
        });

        assert.equal(
            env.localStoragePath,
            path.resolve('custom-uploads')
        );

        assert.ok(path.isAbsolute(env.localStoragePath));
    });

    it('loads Cloudinary credentials from environment variables', () => {
        const env = loadEnv({
            CLOUDINARY_CLOUD_NAME: 'test-cloud',
            CLOUDINARY_API_KEY: 'test-key',
            CLOUDINARY_API_SECRET: 'test-secret',
        });

        assert.equal(env.cloudinaryCloudName, 'test-cloud');
        assert.equal(env.cloudinaryApiKey, 'test-key');
        assert.equal(env.cloudinaryApiSecret, 'test-secret');
    });

    it('allows local storage without Cloudinary credentials', () => {
        const env = loadEnv();

        assert.equal(env.storageDriver, 'local');
        assert.equal(env.cloudinaryCloudName, '');
        assert.equal(env.cloudinaryApiKey, '');
        assert.equal(env.cloudinaryApiSecret, '');
    });
});