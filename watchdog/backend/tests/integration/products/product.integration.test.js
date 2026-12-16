const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

const env = require('../../../src/config/env');
const User = require('../../../src/models/user.model');
const Product = require('../../../src/models/product.model');
const repository = require('../../../src/repositories/product.repository');
const storage = require('../../../src/services-shared/storage.service');
const emailService = require('../../../src/services-shared/email.service');
const app = require('../../../src/app');

describe('Products Integration Tests (Issue 3.3)', () => {
    const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;

    const pdfContent = Buffer.from('%PDF-1.7 test document');

    const pngContent = Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
        'base64'
    );

    const validBody = {
        name: 'Laptop',
        purchaseDate: '2026-01-31',
        warrantyDurationValue: 12,
        warrantyDurationUnit: 'months',
        storeName: 'Electronics Store',
    };

    const originalStorageDriver = env.storageDriver;
    const originalStoragePath = env.localStoragePath;
    const originalSendEmail = emailService.sendEmail;

    let server;
    let baseUrl;
    let storagePath;
    let owner;
    let otherUser;

    async function request(method, endpoint, data, token) {
        const headers = {};

        if (token) {
            headers.Authorization = `Bearer ${token}`;
        }

        let body;

        if (data instanceof FormData) {
            body = data;
        } else if (data !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(data);
        }

        const response = await fetch(
            `${baseUrl}/api/v1${endpoint}`,
            {
                method,
                headers,
                body,
            }
        );

        const contentType = response.headers.get('content-type') || '';

        return {
            status: response.status,
            headers: response.headers,
            body: contentType.includes('application/json')
                ? await response.json()
                : Buffer.from(await response.arrayBuffer()),
        };
    }

    function makeFile(
        content = pdfContent,
        mimeType = 'application/pdf',
        name = 'receipt.pdf'
    ) {
        return {
            content,
            mimeType,
            name,
        };
    }

    function makeForm(fields = {}, files = [], documentTypes) {
        const form = new FormData();

        for (const [key, value] of Object.entries(fields)) {
            form.append(key, String(value));
        }

        for (const file of files) {
            form.append(
                'files',
                new Blob([file.content], { type: file.mimeType }),
                file.name
            );
        }

        if (documentTypes !== undefined) {
            form.append(
                'documentTypes',
                JSON.stringify(documentTypes)
            );
        }

        return form;
    }

    function assertError(result, status, code) {
        assert.equal(result.status, status);
        assert.equal(result.body.success, false);
        assert.equal(result.body.error.code, code);
    }

    async function registerUser(name) {
        const result = await request('POST', '/auth/register', {
            name,
            email: `${randomUUID()}@example.com`,
            password: 'IntegrationPassword123!',
        });

        assert.equal(result.status, 201);
        assert.ok(result.body.data.token);

        return {
            id: result.body.data.user._id,
            token: result.body.data.token,
        };
    }

    async function createProduct(
        fields = validBody,
        files = [],
        documentTypes,
        token = owner.token
    ) {
        const result = await request(
            'POST',
            '/products',
            makeForm(fields, files, documentTypes),
            token
        );

        assert.equal(
            result.status,
            201,
            JSON.stringify(result.body)
        );

        assert.equal(result.body.success, true);

        return result.body.data.product;
    }

    async function storedFiles() {
        return fs.readdir(storagePath);
    }

    async function assertFileExists(storageId, expectedContent) {
        const content = await fs.readFile(
            path.join(storagePath, storageId)
        );

        assert.deepEqual(content, expectedContent);
    }

    async function assertFileDeleted(storageId) {
        await assert.rejects(
            fs.access(path.join(storagePath, storageId)),
            { code: 'ENOENT' }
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
            path.join(os.tmpdir(), 'watchdog-products-test-')
        );

        env.storageDriver = 'local';
        env.localStoragePath = storagePath;

        emailService.sendEmail = async () => {};

        await mongoose.connect(uri, { dbName });

        assert.equal(mongoose.connection.name, dbName);

        await Promise.all([
            User.init(),
            Product.init(),
        ]);

        await new Promise((resolve, reject) => {
            server = app.listen(0, '127.0.0.1', () => {
                baseUrl = `http://127.0.0.1:${server.address().port}`;
                resolve();
            });

            server.once('error', reject);
        });

        owner = await registerUser('Product Owner');
        otherUser = await registerUser('Other User');
    });

    beforeEach(async () => {
        assert.equal(mongoose.connection.name, dbName);

        await Product.deleteMany({});

        for (const file of await storedFiles()) {
            await fs.rm(path.join(storagePath, file), {
                recursive: true,
                force: true,
            });
        }
    });

    after(async () => {
        emailService.sendEmail = originalSendEmail;

        try {
            if (server) {
                await new Promise(resolve => server.close(resolve));
            }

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

    describe('POST /products', () => {
        it('creates a product with a calculated warranty end date', async () => {
            const product = await createProduct();

            assert.equal(product.name, 'Laptop');
            assert.equal(product.userId, owner.id);
            assert.equal(
                product.warrantyEndDate,
                '2027-01-31T00:00:00.000Z'
            );

            const stored = await Product.findById(product._id);

            assert.ok(stored);
            assert.equal(String(stored.userId), owner.id);
            assert.equal(stored.documents.length, 0);
        });

        it('accepts a direct warranty end date', async () => {
            const product = await createProduct({
                name: 'Phone',
                purchaseDate: '2026-01-01',
                warrantyEndDate: '2028-01-01',
            });

            assert.equal(
                product.warrantyEndDate,
                '2028-01-01T00:00:00.000Z'
            );
        });

        it('stores uploaded documents in MongoDB and local storage', async () => {
            const product = await createProduct(
                validBody,
                [
                    makeFile(),
                    makeFile(pngContent, 'image/png', 'product.png'),
                ],
                ['Receipt', 'ProductImage']
            );

            assert.equal(product.documents.length, 2);

            const stored = await Product.findById(product._id);

            assert.equal(stored.documents.length, 2);

            await assertFileExists(
                stored.documents[0].storageId,
                pdfContent
            );

            await assertFileExists(
                stored.documents[1].storageId,
                pngContent
            );

            for (const document of product.documents) {
                assert.equal(document.storageId, undefined);

                assert.equal(
                    document.filePath,
                    `/api/v1/products/${product._id}/documents/${document._id}/file`
                );
            }
        });

        it('rejects missing warranty information', async () => {
            const result = await request(
                'POST',
                '/products',
                makeForm({
                    name: 'Laptop',
                    purchaseDate: '2026-01-31',
                }),
                owner.token
            );

            assertError(result, 422, 'WARRANTY_REQUIRED');
            assert.equal(await Product.countDocuments(), 0);
        });

        it('rejects invalid warranty dates', async () => {
            const result = await request(
                'POST',
                '/products',
                makeForm({
                    name: 'Laptop',
                    purchaseDate: '2026-01-31',
                    warrantyEndDate: '2025-01-31',
                }),
                owner.token
            );

            assertError(result, 400, 'VALIDATION_ERROR');
            assert.equal(await Product.countDocuments(), 0);
        });

        it('rejects unsupported MIME types', async () => {
            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, [
                    makeFile(
                        Buffer.from('text'),
                        'text/plain',
                        'invalid.txt'
                    ),
                ]),
                owner.token
            );

            assertError(result, 400, 'INVALID_FILE_TYPE');
            assert.deepEqual(await storedFiles(), []);
        });

        it('rejects mismatched file signatures without storing any files', async () => {
            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, [
                    makeFile(),
                    makeFile(Buffer.from('invalid PDF content')),
                ]),
                owner.token
            );

            assertError(result, 400, 'INVALID_FILE_TYPE');
            assert.deepEqual(await storedFiles(), []);
            assert.equal(await Product.countDocuments(), 0);
        });

        it('rejects files exceeding 5 MB', async () => {
            const content = Buffer.alloc(5 * 1024 * 1024 + 1);
            pdfContent.copy(content);

            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, [makeFile(content)]),
                owner.token
            );

            assertError(result, 400, 'FILE_TOO_LARGE');
            assert.deepEqual(await storedFiles(), []);
        });

        it('accepts a file at the exact 5 MB limit', async () => {
            const content = Buffer.alloc(5 * 1024 * 1024);
            pdfContent.copy(content);

            const product = await createProduct(
                validBody,
                [makeFile(content)]
            );

            const stored = await Product.findById(product._id);

            await assertFileExists(
                stored.documents[0].storageId,
                content
            );
        });

        it('rejects more than five files', async () => {
            const files = Array.from(
                { length: 6 },
                () => makeFile()
            );

            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, files),
                owner.token
            );

            assertError(result, 400, 'MAX_FILES_EXCEEDED');
            assert.deepEqual(await storedFiles(), []);
        });

        it('rejects mismatched document type counts', async () => {
            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, [makeFile()], []),
                owner.token
            );

            assertError(result, 400, 'VALIDATION_ERROR');
            assert.deepEqual(await storedFiles(), []);
        });
    });

    describe('GET /products', () => {
        it('returns only products belonging to the authenticated user', async () => {
            const owned = await createProduct();

            await createProduct(
                validBody,
                [],
                undefined,
                otherUser.token
            );

            const result = await request(
                'GET',
                '/products',
                undefined,
                owner.token
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.data.products.length, 1);
            assert.equal(result.body.data.products[0]._id, owned._id);
        });

        it('returns expired warranties and protected thumbnail URLs', async () => {
            const product = await createProduct(
                {
                    name: 'Old Laptop',
                    purchaseDate: '2000-01-01',
                    warrantyEndDate: '2001-01-01',
                },
                [makeFile(pngContent, 'image/png', 'product.png')],
                ['ProductImage']
            );

            const result = await request(
                'GET',
                '/products',
                undefined,
                owner.token
            );

            assert.equal(result.status, 200);

            const summary = result.body.data.products[0];

            assert.equal(summary.isWarrantyExpired, true);
            assert.ok(summary.daysUntilExpiration < 0);
            assert.equal(summary.documentsCount, 1);
            assert.equal(summary.documents, undefined);

            assert.equal(
                summary.thumbnailUrl,
                product.documents[0].filePath
            );
        });
    });

    describe('GET /products/:id', () => {
        it('returns full product details', async () => {
            const product = await createProduct(
                validBody,
                [makeFile()]
            );

            const result = await request(
                'GET',
                `/products/${product._id}`,
                undefined,
                owner.token
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.data.product._id, product._id);
            assert.equal(result.body.data.product.documents.length, 1);
        });

        it('rejects invalid product IDs', async () => {
            const result = await request(
                'GET',
                '/products/invalid-id',
                undefined,
                owner.token
            );

            assertError(result, 400, 'VALIDATION_ERROR');
        });

        it('returns 404 for a missing product', async () => {
            const id = new mongoose.Types.ObjectId();

            const result = await request(
                'GET',
                `/products/${id}`,
                undefined,
                owner.token
            );

            assertError(result, 404, 'RESOURCE_NOT_FOUND');
        });
    });

    describe('PUT /products/:id', () => {
        it('updates product details and recalculates warranty dates', async () => {
            const product = await createProduct();

            const result = await request(
                'PUT',
                `/products/${product._id}`,
                {
                    name: 'Updated Laptop',
                    warrantyDurationValue: 1,
                    warrantyDurationUnit: 'months',
                },
                owner.token
            );

            assert.equal(result.status, 200);

            const stored = await Product.findById(product._id);

            assert.equal(stored.name, 'Updated Laptop');

            assert.equal(
                stored.warrantyEndDate.toISOString(),
                '2026-02-28T00:00:00.000Z'
            );
        });

        it('rejects invalid dates without modifying the product', async () => {
            const product = await createProduct();

            const result = await request(
                'PUT',
                `/products/${product._id}`,
                { purchaseDate: '2030-01-01' },
                owner.token
            );

            assertError(result, 400, 'VALIDATION_ERROR');

            const stored = await Product.findById(product._id);

            assert.equal(
                stored.purchaseDate.toISOString(),
                product.purchaseDate
            );
        });
    });

    describe('POST /products/:id/documents', () => {
        it('adds documents to an existing product', async () => {
            const product = await createProduct(
                validBody,
                [makeFile()]
            );

            const result = await request(
                'POST',
                `/products/${product._id}/documents`,
                makeForm({}, [makeFile()]),
                owner.token
            );

            assert.equal(result.status, 201);
            assert.equal(result.body.data.product.documents.length, 2);
            assert.equal((await storedFiles()).length, 2);
        });

        it('enforces the cumulative five-document limit', async () => {
            const product = await createProduct(
                validBody,
                Array.from({ length: 4 }, () => makeFile())
            );

            const result = await request(
                'POST',
                `/products/${product._id}/documents`,
                makeForm({}, [makeFile(), makeFile()]),
                owner.token
            );

            assertError(result, 400, 'MAX_FILES_EXCEEDED');

            const stored = await Product.findById(product._id);

            assert.equal(stored.documents.length, 4);
            assert.equal((await storedFiles()).length, 4);
        });

        it('enforces the document limit during concurrent uploads', async () => {
            const product = await createProduct(
                validBody,
                Array.from({ length: 4 }, () => makeFile())
            );

            const results = await Promise.all([
                request(
                    'POST',
                    `/products/${product._id}/documents`,
                    makeForm({}, [makeFile()]),
                    owner.token
                ),
                request(
                    'POST',
                    `/products/${product._id}/documents`,
                    makeForm({}, [makeFile()]),
                    owner.token
                ),
            ]);

            assert.deepEqual(
                results.map(result => result.status).sort(),
                [201, 400]
            );

            assertError(
                results.find(result => result.status === 400),
                400,
                'MAX_FILES_EXCEEDED'
            );

            const stored = await Product.findById(product._id);

            assert.equal(stored.documents.length, 5);
            assert.equal((await storedFiles()).length, 5);
        });
    });

    describe('GET /products/:id/documents/:docId/file', () => {
        it('returns the original file content to the owner', async () => {
            const product = await createProduct(
                validBody,
                [makeFile()]
            );

            const document = product.documents[0];

            const result = await request(
                'GET',
                `/products/${product._id}/documents/${document._id}/file`,
                undefined,
                owner.token
            );

            assert.equal(result.status, 200);
            assert.deepEqual(result.body, pdfContent);

            assert.match(
                result.headers.get('content-type'),
                /^application\/pdf/
            );

            assert.match(
                result.headers.get('content-disposition'),
                /attachment/
            );

            assert.equal(
                result.headers.get('cache-control'),
                'private, no-store'
            );

            assert.equal(
                result.headers.get('x-content-type-options'),
                'nosniff'
            );
        });
    });

    describe('DELETE /products/:id/documents/:docId', () => {
        it('deletes document metadata and its physical file', async () => {
            const product = await createProduct(
                validBody,
                [makeFile(), makeFile()]
            );

            const stored = await Product.findById(product._id);
            const document = stored.documents[0];

            const result = await request(
                'DELETE',
                `/products/${product._id}/documents/${document._id}`,
                undefined,
                owner.token
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.data.product.documents.length, 1);

            await assertFileDeleted(document.storageId);

            await assertFileExists(
                stored.documents[1].storageId,
                pdfContent
            );

            const updated = await Product.findById(product._id);

            assert.equal(updated.documents.length, 1);

            const download = await request(
                'GET',
                `/products/${product._id}/documents/${document._id}/file`,
                undefined,
                owner.token
            );

            assertError(download, 404, 'RESOURCE_NOT_FOUND');
        });
    });

    describe('DELETE /products/:id', () => {
        it('deletes the product and all associated files', async () => {
            const product = await createProduct(
                validBody,
                [makeFile(), makeFile()]
            );

            const unrelated = await createProduct(
                validBody,
                [makeFile()]
            );

            const stored = await Product.findById(product._id);

            const result = await request(
                'DELETE',
                `/products/${product._id}`,
                undefined,
                owner.token
            );

            assert.equal(result.status, 200);
            assert.equal(result.body.success, true);
            assert.equal(await Product.findById(product._id), null);

            for (const document of stored.documents) {
                await assertFileDeleted(document.storageId);
            }

            assert.ok(await Product.findById(unrelated._id));
            assert.equal((await storedFiles()).length, 1);
        });
    });

    describe('Authentication and ownership', () => {
        it('rejects unauthenticated requests to all product endpoints', async () => {
            const id = new mongoose.Types.ObjectId();
            const docId = new mongoose.Types.ObjectId();

            const operations = [
                ['GET', '/products'],
                ['GET', `/products/${id}`],
                ['POST', '/products'],
                ['PUT', `/products/${id}`],
                ['POST', `/products/${id}/documents`],
                ['DELETE', `/products/${id}/documents/${docId}`],
                ['DELETE', `/products/${id}`],
                ['GET', `/products/${id}/documents/${docId}/file`],
            ];

            for (const [method, endpoint] of operations) {
                const result = await request(method, endpoint);

                assertError(result, 401, 'UNAUTHORIZED');
            }
        });

        it('prevents another user from reading or modifying a product', async () => {
            const product = await createProduct(
                validBody,
                [makeFile()]
            );

            const docId = product.documents[0]._id;
            const endpoint = `/products/${product._id}`;

            const operations = [
                ['GET', endpoint],
                ['PUT', endpoint, { name: 'Unauthorized update' }],
                [
                    'POST',
                    `${endpoint}/documents`,
                    makeForm({}, [makeFile()]),
                ],
                ['DELETE', `${endpoint}/documents/${docId}`],
                ['DELETE', endpoint],
                ['GET', `${endpoint}/documents/${docId}/file`],
            ];

            for (const [method, url, data] of operations) {
                const result = await request(
                    method,
                    url,
                    data,
                    otherUser.token
                );

                assertError(result, 403, 'FORBIDDEN');
            }

            const stored = await Product.findById(product._id);

            assert.equal(stored.name, product.name);
            assert.equal(stored.documents.length, 1);
            assert.equal((await storedFiles()).length, 1);
        });
    });

    describe('Storage rollback', () => {
        it('removes previously uploaded files after a partial upload failure', async t => {
            const originalUpload = storage.uploadFile;
            let uploadCount = 0;

            t.mock.method(storage, 'uploadFile', async file => {
                uploadCount++;

                if (uploadCount === 2) {
                    throw new Error('Simulated storage failure');
                }

                return originalUpload(file);
            });

            t.mock.method(console, 'error', () => {});

            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, [makeFile(), makeFile()]),
                owner.token
            );

            assertError(result, 500, 'INTERNAL_SERVER_ERROR');
            assert.equal(uploadCount, 2);
            assert.equal(await Product.countDocuments(), 0);
            assert.deepEqual(await storedFiles(), []);
        });

        it('removes uploaded files when database creation fails', async t => {
            t.mock.method(repository, 'createProduct', async () => {
                throw new Error('Simulated database failure');
            });

            const result = await request(
                'POST',
                '/products',
                makeForm(validBody, [makeFile()]),
                owner.token
            );

            assert.equal(result.status, 500);
            assert.equal(await Product.countDocuments(), 0);
            assert.deepEqual(await storedFiles(), []);
        });

        it('removes newly uploaded files when adding documents fails', async t => {
            const product = await createProduct(
                validBody,
                [makeFile()]
            );

            const originalFiles = await storedFiles();

            t.mock.method(
                repository,
                'addProductDocuments',
                async () => {
                    throw new Error('Simulated database failure');
                }
            );

            const result = await request(
                'POST',
                `/products/${product._id}/documents`,
                makeForm({}, [makeFile()]),
                owner.token
            );

            assert.equal(result.status, 500);

            const stored = await Product.findById(product._id);

            assert.equal(stored.documents.length, 1);
            assert.deepEqual(await storedFiles(), originalFiles);
        });
    });
});