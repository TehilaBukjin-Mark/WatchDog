const { describe, it, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const Product = require('../../../src/models/product.model');
const repository = require('../../../src/repositories/product.repository');
const storage = require('../../../src/services-shared/storage.service');
const cleanupRepository = require('../../../src/repositories/file-cleanup-task.repository');
const service = require('../../../src/modules/products/product.service');

const USER_ID = new mongoose.Types.ObjectId().toString();
const OTHER_USER_ID = new mongoose.Types.ObjectId().toString();
const PRODUCT_ID = new mongoose.Types.ObjectId().toString();

const validBody = {
    name: 'Laptop',
    purchaseDate: '2026-01-31',
    warrantyDurationValue: 12,
    warrantyDurationUnit: 'months',
};

function makeDocument(overrides = {}) {
    const storageId = new mongoose.Types.ObjectId().toString();

    return {
        fileName: 'receipt.pdf',
        filePath: storageId,
        storageId,
        mimeType: 'application/pdf',
        type: 'Receipt',
        ...overrides,
    };
}

function makeProduct(overrides = {}) {
    return new Product({
        _id: PRODUCT_ID,
        userId: USER_ID,
        name: 'Laptop',
        purchaseDate: new Date('2026-01-31'),
        warrantyEndDate: new Date('2027-01-31'),
        documents: [],
        ...overrides,
    });
}

function makeFile() {
    const buffer = Buffer.from('%PDF-1.7 test document');

    return {
        originalname: 'receipt.pdf',
        mimetype: 'application/pdf',
        buffer,
        size: buffer.length,
    };
}

function expectError(statusCode, code) {
    return error => {
        assert.equal(error.statusCode, statusCode);
        assert.equal(error.code, code);
        return true;
    };
}

function mockUpload(t) {
    return t.mock.method(storage, 'uploadFile', async () => ({
        storageId: 'stored-file',
        filePath: 'stored-file',
    }));
}

describe('Product Service', () => {
    beforeEach(() => {
        mock.method(
            cleanupRepository,
            'createCleanupTask',
            async ({ storageId, productId }) => ({
                _id: new mongoose.Types.ObjectId(),
                storageId,
                productId,
                attempts: 0,
            })
        );

        mock.method(
            cleanupRepository,
            'deleteCleanupTask',
            async () => true
        );

        mock.method(
            cleanupRepository,
            'recordCleanupFailure',
            async () => ({})
        );

        mock.method(
            repository,
            'isStorageFileReferenced',
            async () => false
        );
    });

    afterEach(() => {
        mock.restoreAll();
    });

    let product;

    beforeEach(() => {
        product = makeProduct();
    });

    describe('createProduct', () => {
        it('creates a product and calculates its warranty end date', async t => {
            const create = t.mock.method(
                repository,
                'createProduct',
                async data => makeProduct(data)
            );

            const result = await service.createProduct(USER_ID, validBody);

            assert.equal(result.name, 'Laptop');
            assert.equal(
                result.warrantyEndDate.toISOString(),
                '2027-01-31T00:00:00.000Z'
            );
            assert.equal(create.mock.callCount(), 1);
            assert.equal(create.mock.calls[0].arguments[0].userId, USER_ID);
            assert.deepEqual(result.documents, []);
        });

        it('accepts a direct warranty end date', async t => {
            t.mock.method(
                repository,
                'createProduct',
                async data => makeProduct(data)
            );

            const result = await service.createProduct(USER_ID, {
                name: 'Laptop',
                purchaseDate: '2026-01-31',
                warrantyEndDate: '2028-01-31',
            });

            assert.equal(
                result.warrantyEndDate.toISOString(),
                '2028-01-31T00:00:00.000Z'
            );
        });

        it('rejects a warranty ending before the purchase date', async t => {
            const create = t.mock.method(repository, 'createProduct');

            await assert.rejects(
                service.createProduct(USER_ID, {
                    name: 'Laptop',
                    purchaseDate: '2026-01-31',
                    warrantyEndDate: '2025-01-31',
                }),
                expectError(400, 'VALIDATION_ERROR')
            );

            assert.equal(create.mock.callCount(), 0);
        });

        it('uploads documents and returns protected file URLs', async t => {
            const upload = mockUpload(t);

            const create = t.mock.method(
                repository,
                'createProduct',
                async data => makeProduct(data)
            );

            const result = await service.createProduct(
                USER_ID,
                validBody,
                [makeFile()]
            );

            assert.equal(upload.mock.callCount(), 1);
            assert.equal(result.documents.length, 1);

            const document = result.documents[0];

            assert.equal(
    document.filePath,
    `/api/v1/products/${result._id}/documents/${document._id}/file`);
            assert.equal(Object.hasOwn(document, 'storageId'), false);

            const savedData = create.mock.calls[0].arguments[0];
            assert.ok(savedData._id);
            assert.equal(
     String(savedData._id),
     String(result._id)
);

            assert.equal(savedData.documents[0].storageId, 'stored-file');
        });

        it('rejects invalid file content before uploading', async t => {
            const upload = mockUpload(t);
            const create = t.mock.method(repository, 'createProduct');

            const file = {
                ...makeFile(),
                buffer: Buffer.from('invalid content'),
            };

            await assert.rejects(
                service.createProduct(USER_ID, validBody, [file]),
                expectError(400, 'INVALID_FILE_TYPE')
            );

            assert.equal(upload.mock.callCount(), 0);
            assert.equal(create.mock.callCount(), 0);
        });

        it('cleans up uploaded files after a partial upload failure', async t => {
            let uploadCount = 0;

            t.mock.method(storage, 'uploadFile', async () => {
                uploadCount++;

                if (uploadCount === 2) {
                    throw new Error('Storage failure');
                }

                return {
                    storageId: 'first-file',
                    filePath: 'first-file',
                };
            });

            const remove = t.mock.method(storage, 'deleteFile', async () => {});
            const create = t.mock.method(repository, 'createProduct');

            t.mock.method(console, 'error', () => {});

            await assert.rejects(
                service.createProduct(
                    USER_ID,
                    validBody,
                    [makeFile(), makeFile()]
                ),
                expectError(500, 'INTERNAL_SERVER_ERROR')
            );

            assert.equal(remove.mock.callCount(), 1);
            assert.equal(remove.mock.calls[0].arguments[0], 'first-file');
            assert.equal(create.mock.callCount(), 0);
        });

        it('cleans up uploaded files when database creation fails', async t => {
            mockUpload(t);

            const databaseError = new Error('Database failure');

            t.mock.method(repository, 'createProduct', async () => {
                throw databaseError;
            });

            const remove = t.mock.method(storage, 'deleteFile', async () => {});

            await assert.rejects(
                service.createProduct(USER_ID, validBody, [makeFile()]),
                error => error === databaseError
            );

            assert.equal(remove.mock.callCount(), 1);
            assert.equal(remove.mock.calls[0].arguments[0], 'stored-file');
        });

        it('preserves the original error when rollback also fails', async t => {
            mockUpload(t);

            const databaseError = new Error('Database failure');

            t.mock.method(repository, 'createProduct', async () => {
                throw databaseError;
            });

            t.mock.method(storage, 'deleteFile', async () => {
                throw new Error('Cleanup failure');
            });

            const log = t.mock.method(console, 'error', () => {});

            await assert.rejects(
                service.createProduct(USER_ID, validBody, [makeFile()]),
                error => error === databaseError
            );

            assert.equal(log.mock.callCount(), 1);
        });
    });

    describe('listProducts', () => {
        it('returns an empty list when the user has no products', async t => {
            const find = t.mock.method(
                repository,
                'findUserProducts',
                async () => []
            );

            assert.deepEqual(await service.listProducts(USER_ID), []);
            assert.equal(find.mock.calls[0].arguments[0], USER_ID);
        });

        it('returns summaries with document counts and thumbnails', async t => {
            product = makeProduct({
                documents: [
                    makeDocument(),
                    makeDocument({
                        type: 'ProductImage',
                        mimeType: 'image/png',
                        fileName: 'product.png',
                    }),
                ],
            });

            t.mock.method(
                repository,
                'findUserProducts',
                async () => [product]
            );

            const [result] = await service.listProducts(USER_ID);

            assert.equal(result.documentsCount, 2);
            assert.equal(Object.hasOwn(result, 'documents'), false);

            assert.equal(
                result.thumbnailUrl,
                `/api/v1/products/${PRODUCT_ID}/documents/${product.documents[1]._id}/file`
            );
        });

        it('keeps expired warranties in the list', async t => {
            product = makeProduct({
                purchaseDate: new Date('2000-01-01'),
                warrantyEndDate: new Date('2001-01-01'),
            });

            t.mock.method(
                repository,
                'findUserProducts',
                async () => [product]
            );

            const [result] = await service.listProducts(USER_ID);

            assert.equal(result.isWarrantyExpired, true);
            assert.ok(result.daysUntilExpiration < 0);
            assert.equal(result.thumbnailUrl, null);
        });
    });

    describe('getProductById', () => {
        it('returns full product details to the owner', async t => {
            t.mock.method(repository, 'findProductById', async () => product);

            const result = await service.getProductById(USER_ID, PRODUCT_ID);

            assert.equal(String(result._id), PRODUCT_ID);
            assert.equal(String(result.userId), USER_ID);
            assert.equal(result.name, 'Laptop');
            assert.ok(Array.isArray(result.documents));
        });

        it('rejects invalid product IDs', async t => {
            const find = t.mock.method(repository, 'findProductById');

            await assert.rejects(
                service.getProductById(USER_ID, 'invalid-id'),
                expectError(400, 'VALIDATION_ERROR')
            );

            assert.equal(find.mock.callCount(), 0);
        });

        it('returns 404 for a missing product', async t => {
            t.mock.method(repository, 'findProductById', async () => null);

            await assert.rejects(
                service.getProductById(USER_ID, PRODUCT_ID),
                expectError(404, 'RESOURCE_NOT_FOUND')
            );
        });
    });

    describe('updateProduct', () => {
        it('updates only the requested fields', async t => {
            t.mock.method(repository, 'findProductById', async () => product);

            const update = t.mock.method(
                repository,
                'updateProductById',
                async (id, data) => makeProduct(data)
            );

            const result = await service.updateProduct(
                USER_ID,
                PRODUCT_ID,
                { name: 'Updated Laptop' }
            );

            assert.deepEqual(update.mock.calls[0].arguments, [
                PRODUCT_ID,
                { name: 'Updated Laptop' },
            ]);

            assert.equal(result.name, 'Updated Laptop');
        });

        it('calculates a new warranty end date from duration', async t => {
            t.mock.method(repository, 'findProductById', async () => product);

            const update = t.mock.method(
                repository,
                'updateProductById',
                async (id, data) => makeProduct(data)
            );

            const result = await service.updateProduct(
                USER_ID,
                PRODUCT_ID,
                {
                    warrantyDurationValue: 1,
                    warrantyDurationUnit: 'months',
                }
            );

            assert.equal(
                result.warrantyEndDate.toISOString(),
                '2026-02-28T00:00:00.000Z'
            );

            assert.deepEqual(
                Object.keys(update.mock.calls[0].arguments[1]),
                ['warrantyEndDate']
            );
        });

        it('rejects a purchase date later than the existing warranty end', async t => {
            product = makeProduct({
                purchaseDate: new Date('2020-01-01'),
                warrantyEndDate: new Date('2021-01-01'),
            });

            t.mock.method(repository, 'findProductById', async () => product);

            const update = t.mock.method(repository, 'updateProductById');

            await assert.rejects(
                service.updateProduct(USER_ID, PRODUCT_ID, {
                    purchaseDate: '2022-01-01',
                }),
                {
                    statusCode: 400,
                    code: 'VALIDATION_ERROR',
                    message: 'Warranty end date cannot precede purchase date',
                }
            );

            assert.equal(update.mock.callCount(), 0);
        });

        it('returns 404 when the product disappears during update', async t => {
            t.mock.method(repository, 'findProductById', async () => product);
            t.mock.method(repository, 'updateProductById', async () => null);

            await assert.rejects(
                service.updateProduct(USER_ID, PRODUCT_ID, {
                    name: 'Updated Laptop',
                }),
                expectError(404, 'RESOURCE_NOT_FOUND')
            );
        });
    });

    describe('addDocuments', () => {
        it('adds documents to an existing product', async t => {
            t.mock.method(repository, 'findProductById', async () => product);
            mockUpload(t);

            const add = t.mock.method(
                repository,
                'addProductDocuments',
                async (id, documents) => makeProduct({ documents })
            );

            const result = await service.addDocuments(
                USER_ID,
                PRODUCT_ID,
                [makeFile()]
            );

            assert.equal(result.documents.length, 1);
            assert.equal(add.mock.callCount(), 1);
        });

        it('rejects uploads exceeding the cumulative document limit', async t => {
            product = makeProduct({
                documents: Array.from({ length: 5 }, () => makeDocument()),
            });

            t.mock.method(repository, 'findProductById', async () => product);

            const upload = mockUpload(t);

            await assert.rejects(
                service.addDocuments(USER_ID, PRODUCT_ID, [makeFile()]),
                expectError(400, 'MAX_FILES_EXCEEDED')
            );

            assert.equal(upload.mock.callCount(), 0);
        });

        it('cleans up files when the database update fails', async t => {
            t.mock.method(repository, 'findProductById', async () => product);
            mockUpload(t);

            const databaseError = new Error('Database failure');

            t.mock.method(repository, 'addProductDocuments', async () => {
                throw databaseError;
            });

            const remove = t.mock.method(storage, 'deleteFile', async () => {});

            await assert.rejects(
                service.addDocuments(USER_ID, PRODUCT_ID, [makeFile()]),
                error => error === databaseError
            );

            assert.equal(remove.mock.callCount(), 1);
            assert.equal(remove.mock.calls[0].arguments[0], 'stored-file');
        });

        it('handles a concurrent upload reaching the document limit', async t => {
            const fullProduct = makeProduct({
                documents: Array.from({ length: 5 }, () => makeDocument()),
            });

            let findCount = 0;

            t.mock.method(repository, 'findProductById', async () => {
                return findCount++ === 0 ? product : fullProduct;
            });

            mockUpload(t);

            t.mock.method(
                repository,
                'addProductDocuments',
                async () => null
            );

            const remove = t.mock.method(storage, 'deleteFile', async () => {});

            await assert.rejects(
                service.addDocuments(USER_ID, PRODUCT_ID, [makeFile()]),
                expectError(400, 'MAX_FILES_EXCEEDED')
            );

            assert.equal(remove.mock.callCount(), 1);
        });
    });

    describe('deleteDocument', () => {
        it('removes document metadata and its stored file', async t => {
            product = makeProduct({
                documents: [makeDocument()],
            });

            const document = product.documents[0];

            t.mock.method(repository, 'findProductById', async () => product);

            const removeDocument = t.mock.method(
                repository,
                'removeProductDocument',
                async () => ({
                    updatedProduct: makeProduct(),
                    removedDocument: document,
                })
            );

            const removeFile = t.mock.method(
                storage,
                'deleteFile',
                async () => {}
            );

            const result = await service.deleteDocument(
                USER_ID,
                PRODUCT_ID,
                String(document._id)
            );

            assert.equal(result.documents.length, 0);
            assert.equal(removeDocument.mock.callCount(), 1);
            assert.equal(
                removeFile.mock.calls[0].arguments[0],
                document.storageId
            );
        });

        it('returns 404 when the document does not exist', async t => {
            t.mock.method(repository, 'findProductById', async () => product);
            t.mock.method(repository, 'removeProductDocument', async () => null);

            const remove = t.mock.method(storage, 'deleteFile');

            await assert.rejects(
                service.deleteDocument(
                    USER_ID,
                    PRODUCT_ID,
                    new mongoose.Types.ObjectId().toString()
                ),
                expectError(404, 'RESOURCE_NOT_FOUND')
            );

            assert.equal(remove.mock.callCount(), 0);
        });
    });

    describe('deleteProduct', () => {
        it('deletes the product and all associated files', async t => {
            product = makeProduct({
                documents: [makeDocument(), makeDocument()],
            });

            t.mock.method(repository, 'findProductById', async () => product);

            t.mock.method(
                repository,
                'deleteProductIfDocumentsUnchanged',
                async () => product
            );

            const remove = t.mock.method(storage, 'deleteFile', async () => {});

            assert.equal(
                await service.deleteProduct(USER_ID, PRODUCT_ID),
                true
            );

            assert.equal(remove.mock.callCount(), 2);

            assert.deepEqual(
                remove.mock.calls.map(call => call.arguments[0]),
                product.documents.map(document => document.storageId)
            );
        });

        it('attempts all file deletions even when one fails', async t => {
            product = makeProduct({
                documents: [makeDocument(), makeDocument()],
            });

            t.mock.method(repository, 'findProductById', async () => product);

            t.mock.method(
                repository,
                'deleteProductIfDocumentsUnchanged',
                async () => product
            );

            const remove = t.mock.method(
                storage,
                'deleteFile',
                async storageId => {
                    if (storageId === product.documents[0].storageId) {
                        throw new Error('Storage failure');
                    }
                }
            );

            t.mock.method(console, 'error', () => {});

           const result = await service.deleteProduct(
    USER_ID,
    PRODUCT_ID
);

assert.equal(result, true);

            assert.equal(remove.mock.callCount(), 2);
        });
    });

    describe('getDocumentFile', () => {
        it('returns file content and metadata to the owner', async t => {
            product = makeProduct({
                documents: [makeDocument()],
            });

            const document = product.documents[0];
            const buffer = makeFile().buffer;

            t.mock.method(repository, 'findProductById', async () => product);

            const read = t.mock.method(storage, 'readFile', async () => buffer);

            const result = await service.getDocumentFile(
                USER_ID,
                PRODUCT_ID,
                String(document._id)
            );

            assert.deepEqual(result, {
                buffer,
                fileName: document.fileName,
                mimeType: document.mimeType,
            });

            assert.equal(read.mock.calls[0].arguments[0], document.storageId);
        });

        it('rejects invalid document IDs', async t => {
            t.mock.method(repository, 'findProductById', async () => product);

            const read = t.mock.method(storage, 'readFile');

            await assert.rejects(
                service.getDocumentFile(USER_ID, PRODUCT_ID, 'invalid-id'),
                expectError(400, 'VALIDATION_ERROR')
            );

            assert.equal(read.mock.callCount(), 0);
        });

        it('returns 404 when the document does not exist', async t => {
            t.mock.method(repository, 'findProductById', async () => product);

            const read = t.mock.method(storage, 'readFile');

            await assert.rejects(
                service.getDocumentFile(
                    USER_ID,
                    PRODUCT_ID,
                    new mongoose.Types.ObjectId().toString()
                ),
                expectError(404, 'RESOURCE_NOT_FOUND')
            );

            assert.equal(read.mock.callCount(), 0);
        });

        it('normalizes storage read failures', async t => {
            product = makeProduct({
                documents: [makeDocument()],
            });

            t.mock.method(repository, 'findProductById', async () => product);

            t.mock.method(storage, 'readFile', async () => {
                throw new Error('Storage failure');
            });

            t.mock.method(console, 'error', () => {});

            await assert.rejects(
                service.getDocumentFile(
                    USER_ID,
                    PRODUCT_ID,
                    String(product.documents[0]._id)
                ),
                expectError(500, 'INTERNAL_SERVER_ERROR')
            );
        });
    });

    describe('Ownership protection', () => {
        const documentId = new mongoose.Types.ObjectId().toString();

        const operations = [
            ['getProductById', []],
            ['updateProduct', [{ name: 'Unauthorized update' }]],
            ['addDocuments', [[makeFile()]]],
            ['deleteDocument', [documentId]],
            ['deleteProduct', []],
            ['getDocumentFile', [documentId]],
        ];

        for (const [method, args] of operations) {
            it(`rejects unauthorized access through ${method}`, async t => {
                t.mock.method(
                    repository,
                    'findProductById',
                    async () => product
                );

                const protectedMethods = [
                    t.mock.method(repository, 'updateProductById'),
                    t.mock.method(repository, 'addProductDocuments'),
                    t.mock.method(repository, 'removeProductDocument'),
                    t.mock.method(repository, 'deleteProductIfDocumentsUnchanged'),
                    t.mock.method(storage, 'uploadFile'),
                    t.mock.method(storage, 'deleteFile'),
                    t.mock.method(storage, 'readFile'),
                ];

                await assert.rejects(
                    service[method](OTHER_USER_ID, PRODUCT_ID, ...args),
                    expectError(403, 'FORBIDDEN')
                );

                for (const methodMock of protectedMethods) {
                    assert.equal(methodMock.mock.callCount(), 0);
                }
            });
        }
    });
});

describe('Persistent file cleanup integration', () => {
    it('persists cleanup tasks before deleting the product', async t => {
        const product = makeProduct({
            documents: [makeDocument(), makeDocument()],
        });

        const events = [];

        t.mock.method(repository, 'findProductById', async () => product);

        t.mock.method(cleanupRepository, 'createCleanupTask', async data => {
            events.push('schedule');

            return {
                ...data,
                _id: new mongoose.Types.ObjectId(),
                attempts: 0,
            };
        });

        t.mock.method(repository, 'deleteProductIfDocumentsUnchanged', async () => {
            events.push('delete-product');
            return product;
        });

        t.mock.method(repository, 'isStorageFileReferenced', async () => false);

        t.mock.method(storage, 'deleteFile', async () => {
            events.push('delete-file');
        });

        t.mock.method(cleanupRepository, 'deleteCleanupTask', async () => true);

        await service.deleteProduct(USER_ID, PRODUCT_ID);

        assert.deepEqual(events, [
            'schedule',
            'schedule',
            'delete-product',
            'delete-file',
            'delete-file',
        ]);
    });

    it('does not delete the product when task persistence fails', async t => {
        const product = makeProduct({
            documents: [makeDocument()],
        });

        const error = new Error('Cleanup database unavailable');

        t.mock.method(repository, 'findProductById', async () => product);

        t.mock.method(cleanupRepository, 'createCleanupTask', async () => {
            throw error;
        });

        const removeProduct = t.mock.method(
            repository,
            'deleteProductIfDocumentsUnchanged'
        );

        const removeFile = t.mock.method(storage, 'deleteFile');

        await assert.rejects(
            service.deleteProduct(USER_ID, PRODUCT_ID),
            received => received === error
        );

        assert.equal(removeProduct.mock.callCount(), 0);
        assert.equal(removeFile.mock.callCount(), 0);
    });

    it('does not delete stored files when product deletion fails', async t => {
        const product = makeProduct({
            documents: [makeDocument()],
        });

        const error = new Error('Database deletion failed');

        t.mock.method(repository, 'findProductById', async () => product);

        t.mock.method(cleanupRepository, 'createCleanupTask', async data => ({
            ...data,
            _id: new mongoose.Types.ObjectId(),
            attempts: 0,
        }));

        t.mock.method(repository, 'deleteProductIfDocumentsUnchanged', async () => {
            throw error;
        });

        const removeFile = t.mock.method(storage, 'deleteFile');

        await assert.rejects(
            service.deleteProduct(USER_ID, PRODUCT_ID),
            received => received === error
        );

        assert.equal(removeFile.mock.callCount(), 0);
    });

    it('returns conflict when documents change during product deletion', async t => {
        const product = makeProduct({
            documents: [makeDocument()],
        });

        t.mock.method(repository, 'findProductById', async () => product);

        t.mock.method(cleanupRepository, 'createCleanupTask', async data => ({
            ...data,
            _id: new mongoose.Types.ObjectId(),
            attempts: 0,
        }));

        t.mock.method(
            repository,
            'deleteProductIfDocumentsUnchanged',
            async () => null
        );

        const removeFile = t.mock.method(storage, 'deleteFile');

        await assert.rejects(
            service.deleteProduct(USER_ID, PRODUCT_ID),
            expectError(409, 'CONFLICT')
        );

        assert.equal(removeFile.mock.callCount(), 0);
    });

    it('retains the cleanup task when storage deletion fails', async t => {
        const product = makeProduct({
            documents: [makeDocument()],
        });

        const taskId = new mongoose.Types.ObjectId();

        t.mock.method(repository, 'findProductById', async () => product);

        t.mock.method(cleanupRepository, 'createCleanupTask', async data => ({
            ...data,
            _id: taskId,
            attempts: 0,
        }));

        t.mock.method(
            repository,
            'deleteProductIfDocumentsUnchanged',
            async () => product
        );

        t.mock.method(repository, 'isStorageFileReferenced', async () => false);

        t.mock.method(storage, 'deleteFile', async () => {
            throw new Error('Storage unavailable');
        });

        const recordFailure = t.mock.method(
            cleanupRepository,
            'recordCleanupFailure',
            async () => ({})
        );

        const removeTask = t.mock.method(
            cleanupRepository,
            'deleteCleanupTask'
        );

        t.mock.method(console, 'error', () => {});

       const result = await service.deleteProduct(
    USER_ID,
    PRODUCT_ID
);

assert.equal(result, true);

        assert.equal(recordFailure.mock.callCount(), 1);
        assert.equal(recordFailure.mock.calls[0].arguments[0], taskId);
        assert.equal(removeTask.mock.callCount(), 0);
    });
});
