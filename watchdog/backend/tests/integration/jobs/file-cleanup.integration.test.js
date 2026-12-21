const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

const env = require('../../../src/config/env');
const Product = require('../../../src/models/product.model');
const FileCleanupTask = require('../../../src/models/file-cleanup-task.model');
const productRepository = require('../../../src/repositories/product.repository');
const productService = require('../../../src/modules/products/product.service');
const storage = require('../../../src/services-shared/storage.service');
const { runFileCleanupJob } = require('../../../src/jobs/file-cleanup.job');

describe('File Cleanup Integration Tests (Issue 4.2)', () => {
    const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;
    const userId = new mongoose.Types.ObjectId();
    const content = Buffer.from('%PDF-1.7 integration test');

    const originalStorageDriver = env.storageDriver;
    const originalStoragePath = env.localStoragePath;

    let storagePath;

    async function createProductWithFiles(count = 1) {
        const files = Array.from({ length: count }, (_, index) => ({
            originalname: `receipt-${index}.pdf`,
            mimetype: 'application/pdf',
            buffer: content,
            size: content.length,
        }));

        const product = await productService.createProduct(
            userId,
            {
                name: 'Test Product',
                purchaseDate: '2026-01-01',
                warrantyEndDate: '2028-01-01',
                documentTypes: Array(count).fill('Receipt'),
            },
            files
        );

        return Product.findById(product._id);
    }

    async function assertFileExists(storageId) {
        const buffer = await fs.readFile(
            path.join(storagePath, storageId)
        );

        assert.deepEqual(buffer, content);
    }

    async function assertFileDeleted(storageId) {
        await assert.rejects(
            fs.access(path.join(storagePath, storageId)),
            { code: 'ENOENT' }
        );
    }

    async function makeTasksDue() {
        await FileCleanupTask.updateMany(
            {},
            { $set: { nextRetryAt: new Date(0) } }
        );
    }

    before(async () => {
        const uri = process.env.WATCHDOG_TEST_MONGO_URI;

        assert.ok(uri, 'WATCHDOG_TEST_MONGO_URI is required');
        assert.match(
            uri,
            /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/
        );

        assert.equal(mongoose.connection.readyState, 0);

        storagePath = await fs.mkdtemp(
            path.join(os.tmpdir(), 'watchdog-cleanup-test-')
        );

        env.storageDriver = 'local';
        env.localStoragePath = storagePath;

        await mongoose.connect(uri, { dbName });
        assert.equal(mongoose.connection.name, dbName);

        await Promise.all([
            Product.init(),
            FileCleanupTask.init(),
        ]);
    });

    beforeEach(async () => {
        assert.equal(mongoose.connection.name, dbName);

        await Product.deleteMany({});
        await FileCleanupTask.deleteMany({});

        for (const file of await fs.readdir(storagePath)) {
            await fs.rm(path.join(storagePath, file), {
                recursive: true,
                force: true,
            });
        }
    });

    after(async () => {
        try {
            if (
                mongoose.connection.readyState === 1 &&
                mongoose.connection.name === dbName
            ) {
                await mongoose.connection.dropDatabase();
            }
        } finally {
            try {
                await mongoose.disconnect();
            } finally {
                env.storageDriver = originalStorageDriver;
                env.localStoragePath = originalStoragePath;

                if (storagePath) {
                    await fs.rm(storagePath, {
                        recursive: true,
                        force: true,
                    });
                }
            }
        }
    });

    it('removes cleanup tasks after successful document deletion', async () => {
        const product = await createProductWithFiles(2);
        const [removed, remaining] = product.documents;

        await productService.deleteDocument(
            userId,
            product._id,
            removed._id
        );

        const updated = await Product.findById(product._id);

        assert.equal(updated.documents.length, 1);
        assert.equal(await FileCleanupTask.countDocuments(), 0);

        await assertFileDeleted(removed.storageId);
        await assertFileExists(remaining.storageId);
    });

    it('removes all cleanup tasks after successful product deletion', async () => {
        const product = await createProductWithFiles(2);

        await productService.deleteProduct(userId, product._id);

        assert.equal(await Product.findById(product._id), null);
        assert.equal(await FileCleanupTask.countDocuments(), 0);

        for (const document of product.documents) {
            await assertFileDeleted(document.storageId);
        }
    });

    it('persists failed document cleanup and retries when due', async t => {
        const product = await createProductWithFiles(2);
        const [removed, remaining] = product.documents;

        const failure = t.mock.method(storage, 'deleteFile', async () => {
            throw new Error('Temporary storage failure');
        });

        try {
           const result = await productService.deleteDocument(
    userId,
    product._id,
    removed._id
);

assert.equal(result.documents.length, 1);
        } finally {
            failure.mock.restore();
        }

        const updated = await Product.findById(product._id);
        assert.equal(updated.documents.length, 1);

        const task = await FileCleanupTask.findOne({
            storageId: removed.storageId,
        });

        assert.ok(task);
        assert.equal(task.attempts, 1);
        assert.equal(task.lastError, 'Temporary storage failure');
        assert.ok(task.nextRetryAt > new Date());

        await assertFileExists(removed.storageId);

        await runFileCleanupJob();

        assert.equal(await FileCleanupTask.countDocuments(), 1);
        await assertFileExists(removed.storageId);

        await makeTasksDue();
        await runFileCleanupJob();

        assert.equal(await FileCleanupTask.countDocuments(), 0);
        await assertFileDeleted(removed.storageId);
        await assertFileExists(remaining.storageId);
    });

    it('recovers partially failed product deletion without affecting other products', async t => {
        const product = await createProductWithFiles(2);
        const unrelated = await createProductWithFiles();
        const [failed, successful] = product.documents;

        const originalDelete = storage.deleteFile;

        const failure = t.mock.method(
            storage,
            'deleteFile',
            async storageId => {
                if (storageId === failed.storageId) {
                    throw new Error('Temporary storage failure');
                }

                return originalDelete(storageId);
            }
        );

        try {
           const result = await productService.deleteProduct(
    userId,
    product._id
);

assert.equal(result, true);
        } finally {
            failure.mock.restore();
        }

        assert.equal(await Product.findById(product._id), null);
        assert.equal(await FileCleanupTask.countDocuments(), 1);

        await assertFileExists(failed.storageId);
        await assertFileDeleted(successful.storageId);

        await makeTasksDue();
        await runFileCleanupJob();
        await runFileCleanupJob();

        assert.equal(await FileCleanupTask.countDocuments(), 0);
        await assertFileDeleted(failed.storageId);

        assert.ok(await Product.findById(unrelated._id));
        await assertFileExists(unrelated.documents[0].storageId);
    });

    it('persists cleanup tasks when product creation and rollback fail', async (t) => {
    const createFailure = t.mock.method(
        productRepository,
        'createProduct',
        async () => {
            throw new Error('Temporary database write failure');
        }
    );

    const deleteFailure = t.mock.method(
        storage,
        'deleteFile',
        async () => {
            throw new Error('Temporary storage failure');
        }
    );

    try {
        await assert.rejects(
            createProductWithFiles(),
            { message: 'Temporary database write failure' }
        );
    } finally {
        createFailure.mock.restore();
        deleteFailure.mock.restore();
    }

    assert.equal(await Product.countDocuments(), 0);

    const tasks = await FileCleanupTask.find({});

    assert.equal(tasks.length, 1);

    await assertFileExists(tasks[0].storageId);

    await makeTasksDue();
    await runFileCleanupJob();

    assert.equal(await FileCleanupTask.countDocuments(), 0);

    await assertFileDeleted(tasks[0].storageId);
});

    it('protects referenced files when database deletion fails', async t => {
        const product = await createProductWithFiles();
        const document = product.documents[0];

        const failure = t.mock.method(
            productRepository,
            'deleteProductIfDocumentsUnchanged',
            async () => {
                throw new Error('Temporary database failure');
            }
        );

        try {
            await assert.rejects(
                productService.deleteProduct(userId, product._id),
                { message: 'Temporary database failure' }
            );
        } finally {
            failure.mock.restore();
        }

        assert.ok(await Product.findById(product._id));
        assert.equal(await FileCleanupTask.countDocuments(), 1);

        await makeTasksDue();
        await runFileCleanupJob();

        await assertFileExists(document.storageId);

        const task = await FileCleanupTask.findOne({
            storageId: document.storageId,
        });

        assert.ok(task);
        assert.equal(task.attempts, 0);
        assert.ok(task.nextRetryAt > new Date());

        await productService.deleteProduct(userId, product._id);

        assert.equal(await FileCleanupTask.countDocuments(), 0);
        await assertFileDeleted(document.storageId);
    });

    it('recovers when file deletion succeeds but cleanup task deletion fails', async (t) => {
    const cleanupRepository = require(
        '../../../src/repositories/file-cleanup-task.repository'
    );

    const product = await createProductWithFiles();
    const document = product.documents[0];

    const failure = t.mock.method(
        cleanupRepository,
        'deleteCleanupTask',
        async () => {
            throw new Error('Temporary task deletion failure');
        }
    );

    try {
        const result = await productService.deleteProduct(
            userId,
            product._id
        );

        assert.equal(result, true);
    } finally {
        failure.mock.restore();
    }

    assert.equal(await Product.findById(product._id), null);

    await assertFileDeleted(document.storageId);

    assert.equal(await FileCleanupTask.countDocuments(), 1);

    await makeTasksDue();
    await runFileCleanupJob();

    assert.equal(await FileCleanupTask.countDocuments(), 0);

    await assertFileDeleted(document.storageId);
});

    it('recovers persisted cleanup tasks in a fresh Node.js process', async t => {
        const { execFile } = require('node:child_process');
        const { promisify } = require('node:util');
        const execFileAsync = promisify(execFile);

        const product = await createProductWithFiles();
        const document = product.documents[0];

        const failure = t.mock.method(
            storage,
            'deleteFile',
            async () => {
                throw new Error('Storage unavailable before restart');
            }
        );

        try {
           const result = await productService.deleteProduct(
    userId,
    product._id
);

assert.equal(result, true);
        } finally {
            failure.mock.restore();
        }

        assert.equal(await Product.findById(product._id), null);
        assert.equal(await FileCleanupTask.countDocuments(), 1);
        await assertFileExists(document.storageId);

        await makeTasksDue();

        const childScript = `
            const mongoose = require('mongoose');
            const env = require('./src/config/env');

            env.storageDriver = 'local';
            env.localStoragePath = process.env.CLEANUP_TEST_STORAGE_PATH;

            const { runFileCleanupJob } =
                require('./src/jobs/file-cleanup.job');

            async function main() {
                try {
                    const dbName = process.env.CLEANUP_TEST_DB_NAME;

                    if (!/^watchdog_test_[a-f0-9]{32}$/.test(dbName)) {
                        throw new Error('Invalid test database name');
                    }

                    await mongoose.connect(
                        process.env.WATCHDOG_TEST_MONGO_URI,
                        { dbName }
                    );

                    await runFileCleanupJob();
                } finally {
                    await mongoose.disconnect();
                }
            }

            main().catch(error => {
                console.error(error);
                process.exitCode = 1;
            });
        `;

        await execFileAsync(
            process.execPath,
            ['-e', childScript],
            {
                cwd: path.resolve(__dirname, '../../..'),
                env: {
                    ...process.env,
                    CLEANUP_TEST_DB_NAME: dbName,
                    CLEANUP_TEST_STORAGE_PATH: storagePath,
                },
                timeout: 30000,
            }
        );

        assert.equal(await FileCleanupTask.countDocuments(), 0);
        await assertFileDeleted(document.storageId);
    });

    it('preserves all documents when a concurrent addition prevents product deletion', async t => {
        const product = await createProductWithFiles();
        const originalDocument = product.documents[0];

        const originalDelete =
            productRepository.deleteProductIfDocumentsUnchanged;

        const file = {
            originalname: 'additional-receipt.pdf',
            mimetype: 'application/pdf',
            buffer: content,
            size: content.length,
        };

        const deletion = t.mock.method(
            productRepository,
            'deleteProductIfDocumentsUnchanged',
            async (...args) => {
                await productService.addDocuments(
                    userId,
                    product._id,
                    [file],
                    ['Receipt']
                );

                return originalDelete(...args);
            }
        );

        try {
            await assert.rejects(
                productService.deleteProduct(userId, product._id),
                { message: 'Product documents changed during deletion' }
            );
        } finally {
            deletion.mock.restore();
        }

        const saved = await Product.findById(product._id);

        assert.ok(saved);
        assert.equal(saved.documents.length, 2);
        assert.equal(await FileCleanupTask.countDocuments(), 1);

        await makeTasksDue();
        await runFileCleanupJob();

        for (const document of saved.documents) {
            await assertFileExists(document.storageId);
        }

        assert.equal((await fs.readdir(storagePath)).length, 2);

        const task = await FileCleanupTask.findOne({
            storageId: originalDocument.storageId,
        });

        assert.ok(task);
        assert.equal(task.attempts, 0);

        await productService.deleteProduct(userId, product._id);

        assert.equal(await Product.findById(product._id), null);
        assert.equal(await FileCleanupTask.countDocuments(), 0);
        assert.deepEqual(await fs.readdir(storagePath), []);
    });

    it('cleans uploaded files when a concurrent product deletion prevents document addition', async t => {
        const product = await createProductWithFiles();

        const file = {
            originalname: 'concurrent-receipt.pdf',
            mimetype: 'application/pdf',
            buffer: content,
            size: content.length,
        };

        const originalAdd = productRepository.addProductDocuments;

        let uploadedStorageId;

        const addition = t.mock.method(
            productRepository,
            'addProductDocuments',
            async (productId, documents) => {
                uploadedStorageId = documents[0].storageId;

                await assertFileExists(uploadedStorageId);

                await productService.deleteProduct(
                    userId,
                    productId
                );

                return originalAdd(productId, documents);
            }
        );

        try {
            await assert.rejects(
                productService.addDocuments(
                    userId,
                    product._id,
                    [file],
                    ['Receipt']
                ),
                error => {
                    assert.equal(error.code, 'RESOURCE_NOT_FOUND');
                    return true;
                }
            );
        } finally {
            addition.mock.restore();
        }

        assert.ok(uploadedStorageId);
        assert.equal(await Product.findById(product._id), null);

        await assertFileDeleted(uploadedStorageId);

        for (const document of product.documents) {
            await assertFileDeleted(document.storageId);
        }

        assert.equal(await FileCleanupTask.countDocuments(), 0);
        assert.deepEqual(await fs.readdir(storagePath), []);
    });


});
