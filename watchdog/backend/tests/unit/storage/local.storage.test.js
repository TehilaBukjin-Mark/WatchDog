const { describe, it, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const {
    createLocalStorage,
} = require('../../../src/services-shared/storage/local.storage');

describe('Local Storage', () => {
    let storagePath;
    let storage;

    const file = {
        originalname: 'receipt.pdf',
        mimetype: 'application/pdf',
        buffer: Buffer.from('%PDF-1.4\nTest document'),
    };

    beforeEach(async () => {
        storagePath = await fs.mkdtemp(
            path.join(os.tmpdir(), 'watchdog-storage-')
        );

        storage = createLocalStorage(storagePath);
    });

    afterEach(async () => {
        await fs.rm(storagePath, {
            recursive: true,
            force: true,
        });
    });

    it('uploads and reads a file successfully', async () => {
        const result = await storage.uploadFile(file);

        assert.ok(result.storageId.endsWith('.pdf'));
        assert.equal(result.filePath, result.storageId);

        const content = await storage.readFile(result.storageId);

        assert.deepEqual(content, file.buffer);
    });

    it('creates the storage directory when missing', async () => {
        const nestedPath = path.join(storagePath, 'uploads');
        const nestedStorage = createLocalStorage(nestedPath);

        const result = await nestedStorage.uploadFile(file);

        const content = await fs.readFile(
            path.join(nestedPath, result.storageId)
        );

        assert.deepEqual(content, file.buffer);
    });

    it('generates unique IDs without overwriting files', async () => {
        const secondFile = {
            ...file,
            buffer: Buffer.from('%PDF-1.4\nSecond document'),
        };

        const [first, second] = await Promise.all([
            storage.uploadFile(file),
            storage.uploadFile(secondFile),
        ]);

        assert.notEqual(first.storageId, second.storageId);

        assert.deepEqual(
            await storage.readFile(first.storageId),
            file.buffer
        );

        assert.deepEqual(
            await storage.readFile(second.storageId),
            secondFile.buffer
        );
    });

    it('supports all allowed MIME types', async () => {
        const types = [
            ['image/jpeg', '.jpg'],
            ['image/png', '.png'],
            ['image/webp', '.webp'],
            ['application/pdf', '.pdf'],
        ];

        for (const [mimetype, extension] of types) {
            const result = await storage.uploadFile({
                ...file,
                mimetype,
            });

            assert.ok(result.storageId.endsWith(extension));
        }
    });

    it('deletes an existing file', async () => {
        const result = await storage.uploadFile(file);

        await storage.deleteFile(result.storageId);

        await assert.rejects(
            () => storage.readFile(result.storageId),
            { code: 'ENOENT' }
        );
    });

    it('allows repeated deletion of the same file', async () => {
        const result = await storage.uploadFile(file);

        await storage.deleteFile(result.storageId);

        await assert.doesNotReject(
            () => storage.deleteFile(result.storageId)
        );
    });

    it('rejects unsupported file types', async () => {
        await assert.rejects(
            () => storage.uploadFile({
                ...file,
                mimetype: 'application/zip',
            }),
            /Unsupported file type/
        );

        assert.deepEqual(await fs.readdir(storagePath), []);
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

    it('rejects unsafe storage IDs', async () => {
        const invalidIds = [
            '../receipt.pdf',
            '..\\receipt.pdf',
            '/receipt.pdf',
            'C:\\receipt.pdf',
            'receipt.pdf',
            '',
            null,
        ];

        for (const id of invalidIds) {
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

    it('does not use the original filename as a storage path', async () => {
        const result = await storage.uploadFile({
            ...file,
            originalname: '../../receipt.pdf',
        });

        assert.equal(
            path.basename(result.storageId),
            result.storageId
        );

        assert.deepEqual(
            await storage.readFile(result.storageId),
            file.buffer
        );
    });

    it('rejects invalid storage configuration', () => {
        for (const value of ['', '   ', null, undefined]) {
            assert.throws(
                () => createLocalStorage(value),
                /Local storage path is required/
            );
        }
    });
});