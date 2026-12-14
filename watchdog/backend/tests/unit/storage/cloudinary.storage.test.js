const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { Writable } = require('node:stream');

const {
    createCloudinaryStorage,
} = require('../../../src/services-shared/storage/cloudinary.storage');

describe('Cloudinary Storage', () => {
    let client;
    let storage;
    let calls;

    const originalFetch = global.fetch;

    const config = {
        cloudName: 'test-cloud',
        apiKey: 'test-key',
        apiSecret: 'test-secret',
    };

    const file = {
        originalname: 'receipt.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\nTest document'),
    };

    const legacyImageId =
        'watchdog/image/12345678-1234-1234-1234-123456789abc';

    beforeEach(() => {
        calls = {
            config: [],
            uploads: [],
            downloads: [],
            deletions: [],
        };

        client = {
            config(options) {
                calls.config.push(options);
            },

            uploader: {
                upload_stream(options, callback) {
                    return new Writable({
                        write(chunk, encoding, done) {
                            calls.uploads.push({
                                options,
                                buffer: Buffer.from(chunk),
                            });

                            done();
                        },

                        final(done) {
                            callback(null, {
                                public_id: options.public_id,
                            });

                            done();
                        },
                    });
                },

                async destroy(storageId, options) {
                    calls.deletions.push({
                        storageId,
                        options,
                    });

                    return { result: 'ok' };
                },
            },

            utils: {
                private_download_url(storageId, format, options) {
                    calls.downloads.push({
                        storageId,
                        format,
                        options,
                    });

                    return 'https://example.com/private-file';
                },
            },
        };

        storage = createCloudinaryStorage(config, client);
    });

    afterEach(() => {
        global.fetch = originalFetch;
    });

    it('configures Cloudinary with the supplied credentials', () => {
        assert.deepEqual(calls.config[0], {
            cloud_name: config.cloudName,
            api_key: config.apiKey,
            api_secret: config.apiSecret,
            secure: true,
        });
    });

    it('rejects missing credentials', () => {
        for (const key of Object.keys(config)) {
            assert.throws(
                () => createCloudinaryStorage(
                    { ...config, [key]: '' },
                    client
                ),
                /Cloudinary credentials are required/
            );
        }
    });

    it('uploads PDFs as authenticated raw files', async () => {
        const result = await storage.uploadFile(file);
        const upload = calls.uploads[0];

        assert.match(
            result.storageId,
            /^watchdog\/raw\/[a-f0-9-]{36}\.pdf$/
        );

        assert.equal(result.filePath, result.storageId);
        assert.equal(upload.options.public_id, result.storageId);
        assert.equal(upload.options.resource_type, 'raw');
        assert.equal(upload.options.type, 'authenticated');
        assert.equal(upload.options.overwrite, false);
        assert.deepEqual(upload.buffer, file.buffer);
    });

    it('uploads images as authenticated raw files with matching extensions', async () => {
        for (const [mimetype, extension] of [
            ['image/jpeg', 'jpg'],
            ['image/png', 'png'],
            ['image/webp', 'webp'],
        ]) {
            const image = {
                originalname: `test.${extension}`,
                mimetype,
                buffer: Buffer.from('Test image content'),
            };

            const result = await storage.uploadFile(image);
            const upload = calls.uploads.at(-1);

            assert.match(
                result.storageId,
                new RegExp(
                    `^watchdog/raw/[a-f0-9-]{36}\\.${extension}$`
                )
            );

            assert.equal(result.filePath, result.storageId);
            assert.equal(upload.options.public_id, result.storageId);
            assert.equal(upload.options.resource_type, 'raw');
            assert.equal(upload.options.type, 'authenticated');
            assert.equal(upload.options.overwrite, false);
            assert.deepEqual(upload.buffer, image.buffer);
        }
    });

    it('generates unique storage IDs', async () => {
        const [first, second] = await Promise.all([
            storage.uploadFile(file),
            storage.uploadFile(file),
        ]);

        assert.notEqual(first.storageId, second.storageId);
    });

    it('rejects unsupported file types', async () => {
        await assert.rejects(
            () => storage.uploadFile({
                ...file,
                mimetype: 'application/zip',
            }),
            /Unsupported file type/
        );

        assert.equal(calls.uploads.length, 0);
    });

    it('rejects invalid file buffers', async () => {
        await assert.rejects(
            () => storage.uploadFile({
                ...file,
                buffer: 'invalid buffer',
            }),
            /Invalid file buffer/
        );
    });

    it('reads files using temporary authenticated URLs', async () => {
        const { storageId } = await storage.uploadFile(file);

        global.fetch = async (url, options) => {
            assert.equal(url, 'https://example.com/private-file');
            assert.ok(options.signal);

            return new Response(file.buffer, {
                status: 200,
            });
        };

        const content = await storage.readFile(storageId);
        const download = calls.downloads[0];

        assert.deepEqual(content, file.buffer);
        assert.equal(download.storageId, storageId);
        assert.equal(download.options.resource_type, 'raw');
        assert.equal(download.options.type, 'authenticated');

        const now = Math.floor(Date.now() / 1000);

        assert.ok(download.options.expires_at > now);
        assert.ok(download.options.expires_at <= now + 60);
    });

    it('supports downloading legacy image files', async () => {
        const buffer = Buffer.from('Legacy image content');

        global.fetch = async () => new Response(buffer, {
            status: 200,
        });

        const content = await storage.readFile(legacyImageId);
        const download = calls.downloads[0];

        assert.deepEqual(content, buffer);
        assert.equal(download.storageId, legacyImageId);
        assert.equal(download.options.resource_type, 'image');
        assert.equal(download.options.type, 'authenticated');
    });

    it('rejects failed file downloads', async () => {
        const { storageId } = await storage.uploadFile(file);

        global.fetch = async () => new Response(null, {
            status: 403,
        });

        await assert.rejects(
            () => storage.readFile(storageId),
            /Failed to read stored file/
        );
    });

    it('deletes files using the correct resource type', async () => {
        for (const mimetype of [
            'application/pdf',
            'image/jpeg',
            'image/png',
            'image/webp',
        ]) {
            const { storageId } = await storage.uploadFile({
                ...file,
                mimetype,
            });

            await storage.deleteFile(storageId);

            assert.deepEqual(calls.deletions.at(-1), {
                storageId,
                options: {
                    resource_type: 'raw',
                    type: 'authenticated',
                    invalidate: true,
                },
            });
        }

        await storage.deleteFile(legacyImageId);

        assert.deepEqual(calls.deletions.at(-1), {
            storageId: legacyImageId,
            options: {
                resource_type: 'image',
                type: 'authenticated',
                invalidate: true,
            },
        });
    });

    it('allows deletion of files that no longer exist', async () => {
        const { storageId } = await storage.uploadFile(file);

        client.uploader.destroy = async () => ({
            result: 'not found',
        });

        await assert.doesNotReject(
            () => storage.deleteFile(storageId)
        );
    });

    it('rejects failed file deletions', async () => {
        const { storageId } = await storage.uploadFile(file);

        client.uploader.destroy = async () => ({
            result: 'error',
        });

        await assert.rejects(
            () => storage.deleteFile(storageId),
            /Failed to delete stored file/
        );
    });

    it('rejects invalid storage IDs', async () => {
        for (const id of [
            '../file.pdf',
            'invalid',
            '',
            null,
            'watchdog/raw/12345678-1234-1234-1234-123456789abc.exe',
            'watchdog/raw/12345678-1234-1234-1234-123456789abc',
        ]) {
            await assert.rejects(
                () => storage.readFile(id),
                /Invalid storage ID/
            );

            await assert.rejects(
                () => storage.deleteFile(id),
                /Invalid storage ID/
            );
        }
    });

    it('propagates upload failures', async () => {
        client.uploader.upload_stream = (options, callback) => {
            return new Writable({
                write(chunk, encoding, done) {
                    done();
                },

                final(done) {
                    callback(new Error('Cloudinary upload failed'));
                    done();
                },
            });
        };

        await assert.rejects(
            () => storage.uploadFile(file),
            /Cloudinary upload failed/
        );
    });
});