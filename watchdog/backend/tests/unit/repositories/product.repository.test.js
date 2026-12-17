
const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const modelPath = require.resolve(
    '../../../src/models/product.model'
);

const repositoryPath = require.resolve(
    '../../../src/repositories/product.repository'
);

const originalModelCache = require.cache[modelPath];
const originalRepositoryCache = require.cache[repositoryPath];

const mockProduct = {};

require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: mockProduct,
};

delete require.cache[repositoryPath];

const repository = require(repositoryPath);

beforeEach(() => {
    for (const key of Object.keys(mockProduct)) {
        delete mockProduct[key];
    }
});

after(() => {
    if (originalModelCache) {
        require.cache[modelPath] = originalModelCache;
    } else {
        delete require.cache[modelPath];
    }

    if (originalRepositoryCache) {
        require.cache[repositoryPath] = originalRepositoryCache;
    } else {
        delete require.cache[repositoryPath];
    }
});

const PRODUCT_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439012';
const DOCUMENT_ID = '507f1f77bcf86cd799439013';

const productData = {
    userId: USER_ID,
    name: 'Laptop',
    purchaseDate: new Date('2030-01-01T00:00:00Z'),
    warrantyEndDate: new Date('2032-01-01T00:00:00Z'),
    storeName: 'Test Store',
    notes: 'Test notes',
};

const updateOptions = {
    new: true,
    runValidators: true,
};



test('createProduct passes product data to the model', async (t) => {
    const product = { _id: PRODUCT_ID, ...productData };

    mockProduct.create = t.mock.fn(async () => product);

    const result = await repository.createProduct(productData);

    assert.equal(mockProduct.create.mock.callCount(), 1);
    assert.deepEqual(
        mockProduct.create.mock.calls[0].arguments,
        [productData]
    );
    assert.equal(result, product);
});

test('findProductById returns the matching product', async (t) => {
    const product = { _id: PRODUCT_ID, ...productData };

    mockProduct.findById = t.mock.fn(async () => product);

    const result = await repository.findProductById(PRODUCT_ID);

    assert.equal(mockProduct.findById.mock.callCount(), 1);
    assert.deepEqual(
        mockProduct.findById.mock.calls[0].arguments,
        [PRODUCT_ID]
    );
    assert.equal(result, product);
});

test('findProductById returns null when product does not exist', async (t) => {
    mockProduct.findById = t.mock.fn(async () => null);

    assert.equal(
        await repository.findProductById(PRODUCT_ID),
        null
    );
});

test('findUserProducts filters by user and sorts by warranty end date', async (t) => {
    const products = [{ _id: PRODUCT_ID, ...productData }];

    const sort = t.mock.fn(async () => products);

    mockProduct.find = t.mock.fn(() => ({ sort }));

    const result = await repository.findUserProducts(USER_ID);

    assert.equal(mockProduct.find.mock.callCount(), 1);
    assert.deepEqual(
        mockProduct.find.mock.calls[0].arguments,
        [{ userId: USER_ID }]
    );

    assert.equal(sort.mock.callCount(), 1);
    assert.deepEqual(
        sort.mock.calls[0].arguments,
        [{ warrantyEndDate: 1 }]
    );

    assert.equal(result, products);
});

test('findUserProducts returns an empty array when no products exist', async (t) => {
    mockProduct.find = t.mock.fn(() => ({
        sort: async () => [],
    }));

    assert.deepEqual(
        await repository.findUserProducts(USER_ID),
        []
    );
});

test('updateProductById updates allowed fields and enables validators', async (t) => {
    const updates = {
        name: 'Updated Laptop',
        purchaseDate: new Date('2030-02-01T00:00:00Z'),
        warrantyEndDate: new Date('2033-01-01T00:00:00Z'),
        storeName: 'New Store',
        notes: null,
    };

    const updatedProduct = {
        _id: PRODUCT_ID,
        ...productData,
        ...updates,
    };

    mockProduct.findByIdAndUpdate = t.mock.fn(
        async () => updatedProduct
    );

    const result = await repository.updateProductById(
        PRODUCT_ID,
        updates
    );

    assert.equal(mockProduct.findByIdAndUpdate.mock.callCount(), 1);
    assert.deepEqual(
        mockProduct.findByIdAndUpdate.mock.calls[0].arguments,
        [PRODUCT_ID, { $set: updates }, updateOptions]
    );

    assert.equal(result, updatedProduct);
});

test('updateProductById ignores unsupported fields', async (t) => {
    const updates = {
        name: 'Updated Laptop',
        userId: 'another-user',
        documents: [],
        createdAt: new Date(),
    };

    mockProduct.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.updateProductById(PRODUCT_ID, updates);

    assert.deepEqual(
        mockProduct.findByIdAndUpdate.mock.calls[0].arguments,
        [
            PRODUCT_ID,
            { $set: { name: 'Updated Laptop' } },
            updateOptions,
        ]
    );
});

test('updateProductById does not modify the input data', async (t) => {
    const updates = Object.freeze({
        name: 'Updated Laptop',
        userId: 'another-user',
    });

    mockProduct.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.updateProductById(PRODUCT_ID, updates);

    assert.deepEqual(updates, {
        name: 'Updated Laptop',
        userId: 'another-user',
    });
});

test('updateProductById returns null when product does not exist', async (t) => {
    mockProduct.findByIdAndUpdate = t.mock.fn(async () => null);

    assert.equal(
        await repository.updateProductById(
            PRODUCT_ID,
            { name: 'Updated Laptop' }
        ),
        null
    );
});

test('deleteProductById returns true when product is deleted', async (t) => {
    mockProduct.findByIdAndDelete = t.mock.fn(
        async () => ({ _id: PRODUCT_ID })
    );

    assert.equal(
        await repository.deleteProductById(PRODUCT_ID),
        true
    );

    assert.equal(mockProduct.findByIdAndDelete.mock.callCount(), 1);
    assert.deepEqual(
        mockProduct.findByIdAndDelete.mock.calls[0].arguments,
        [PRODUCT_ID]
    );
});

test('deleteProductById returns false when product does not exist', async (t) => {
    mockProduct.findByIdAndDelete = t.mock.fn(async () => null);

    assert.equal(
        await repository.deleteProductById(PRODUCT_ID),
        false
    );
});

test('findProductsWarrantyEndingBetween queries an inclusive date range', async (t) => {
    const startDate = new Date('2032-01-01T00:00:00Z');
    const endDate = new Date('2032-01-07T00:00:00Z');

    const products = [{ _id: PRODUCT_ID, ...productData }];

    mockProduct.find = t.mock.fn(async () => products);

    const result = await repository.findProductsWarrantyEndingBetween(
        startDate,
        endDate
    );

    assert.equal(mockProduct.find.mock.callCount(), 1);
    assert.deepEqual(
        mockProduct.find.mock.calls[0].arguments,
        [{
            warrantyEndDate: {
                $gte: startDate,
                $lte: endDate,
            },
        }]
    );

    assert.equal(result, products);
});

test('findProductsWarrantyEndingBetween returns an empty array', async (t) => {
    mockProduct.find = t.mock.fn(async () => []);

    const result = await repository.findProductsWarrantyEndingBetween(
        new Date('2032-01-01T00:00:00Z'),
        new Date('2032-01-07T00:00:00Z')
    );

    assert.deepEqual(result, []);
});



const documentData = {
    fileName: 'receipt.pdf',
    filePath: '/uploads/receipt.pdf',
    storageId: 'receipt-storage-id',
    mimeType: 'application/pdf',
    type: 'Receipt',
};

test('addProductDocuments uses an atomic document limit check', async (t) => {
    const newDocuments = [
        documentData,
        { ...documentData, fileName: 'receipt2.pdf' },
    ];

    const updatedProduct = {
        _id: PRODUCT_ID,
        documents: newDocuments,
    };

    mockProduct.findOneAndUpdate = t.mock.fn(
        async () => updatedProduct
    );

    const result = await repository.addProductDocuments(
        PRODUCT_ID,
        newDocuments
    );

    assert.equal(mockProduct.findOneAndUpdate.mock.callCount(), 1);

    assert.deepEqual(
        mockProduct.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: PRODUCT_ID,
                $expr: {
                    $lte: [
                        {
                            $add: [
                                { $size: '$documents' },
                                2,
                            ],
                        },
                        5,
                    ],
                },
            },
            {
                $push: {
                    documents: { $each: newDocuments },
                },
            },
            updateOptions,
        ]
    );

    assert.equal(result, updatedProduct);
});

test('addProductDocuments returns null when the product is missing or the limit is exceeded', async (t) => {
    mockProduct.findOneAndUpdate = t.mock.fn(async () => null);

    const result = await repository.addProductDocuments(
        PRODUCT_ID,
        [documentData]
    );

    assert.equal(result, null);
});

test('removeProductDocument returns the updated product and removed document', async (t) => {
    const removedDocument = {
        _id: DOCUMENT_ID,
        ...documentData,
    };

    const findDocument = t.mock.fn(() => removedDocument);

    const product = {
        _id: PRODUCT_ID,
        documents: { id: findDocument },
    };

    const updatedProduct = {
        _id: PRODUCT_ID,
        documents: [],
    };

    mockProduct.findOne = t.mock.fn(async () => product);

    mockProduct.findOneAndUpdate = t.mock.fn(
        async () => updatedProduct
    );

    const result = await repository.removeProductDocument(
        PRODUCT_ID,
        DOCUMENT_ID
    );

    const expectedFilter = {
        _id: PRODUCT_ID,
        'documents._id': DOCUMENT_ID,
    };

    assert.equal(mockProduct.findOne.mock.callCount(), 1);

    assert.deepEqual(
        mockProduct.findOne.mock.calls[0].arguments,
        [expectedFilter]
    );

    assert.equal(findDocument.mock.callCount(), 1);

    assert.deepEqual(
        findDocument.mock.calls[0].arguments,
        [DOCUMENT_ID]
    );

    assert.equal(mockProduct.findOneAndUpdate.mock.callCount(), 1);

    assert.deepEqual(
        mockProduct.findOneAndUpdate.mock.calls[0].arguments,
        [
            expectedFilter,
            {
                $pull: {
                    documents: { _id: DOCUMENT_ID },
                },
            },
            updateOptions,
        ]
    );

    assert.deepEqual(result, {
        updatedProduct,
        removedDocument,
    });

    assert.equal(
        result.removedDocument.storageId,
        documentData.storageId
    );
});

test('removeProductDocument returns null when the product or document does not exist', async (t) => {
    mockProduct.findOne = t.mock.fn(async () => null);

    mockProduct.findOneAndUpdate = t.mock.fn();

    const result = await repository.removeProductDocument(
        PRODUCT_ID,
        DOCUMENT_ID
    );

    assert.equal(result, null);

    assert.equal(
        mockProduct.findOneAndUpdate.mock.callCount(),
        0
    );
});

test('removeProductDocument returns null when another request removes the document first', async (t) => {
    const removedDocument = {
        _id: DOCUMENT_ID,
        ...documentData,
    };

    mockProduct.findOne = t.mock.fn(async () => ({
        _id: PRODUCT_ID,
        documents: {
            id: () => removedDocument,
        },
    }));

    mockProduct.findOneAndUpdate = t.mock.fn(async () => null);

    const result = await repository.removeProductDocument(
        PRODUCT_ID,
        DOCUMENT_ID
    );

    assert.equal(result, null);
    assert.equal(mockProduct.findOneAndUpdate.mock.callCount(), 1);
});



const errorCases = [
    {
        method: 'createProduct',
        modelMethod: 'create',
        args: [productData],
    },
    {
        method: 'findProductById',
        modelMethod: 'findById',
        args: [PRODUCT_ID],
    },
    {
        method: 'updateProductById',
        modelMethod: 'findByIdAndUpdate',
        args: [PRODUCT_ID, { name: 'Updated Laptop' }],
    },
    {
        method: 'addProductDocuments',
        modelMethod: 'findOneAndUpdate',
        args: [PRODUCT_ID, [documentData]],
    },
    {
        method: 'removeProductDocument',
        modelMethod: 'findOne',
        args: [PRODUCT_ID, DOCUMENT_ID],
    },
    {
        method: 'deleteProductById',
        modelMethod: 'findByIdAndDelete',
        args: [PRODUCT_ID],
    },
    {
        method: 'findProductsWarrantyEndingBetween',
        modelMethod: 'find',
        args: [
            new Date('2032-01-01T00:00:00Z'),
            new Date('2032-01-07T00:00:00Z'),
        ],
    },
    {
    method: 'deleteProductAndReturnDocument',
    modelMethod: 'findByIdAndDelete',
    args: [PRODUCT_ID],
    },
];

for (const { method, modelMethod, args } of errorCases) {
    test(`${method} propagates database errors`, async (t) => {
        const error = new Error('Database error');

        mockProduct[modelMethod] = t.mock.fn(async () => {
            throw error;
        });

        await assert.rejects(
            () => repository[method](...args),
            receivedError => receivedError === error
        );
    });
}

test('findUserProducts propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockProduct.find = t.mock.fn(() => ({
        sort: t.mock.fn(async () => {
            throw error;
        }),
    }));

    await assert.rejects(
        () => repository.findUserProducts(USER_ID),
        receivedError => receivedError === error
    );
});

test('removeProductDocument propagates errors during removal', async (t) => {
    const error = new Error('Database update error');

    mockProduct.findOne = t.mock.fn(async () => ({
        _id: PRODUCT_ID,
        documents: {
            id: () => ({
                _id: DOCUMENT_ID,
                ...documentData,
            }),
        },
    }));

    mockProduct.findOneAndUpdate = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.removeProductDocument(
            PRODUCT_ID,
            DOCUMENT_ID
        ),
        receivedError => receivedError === error
    );
});


test('updateProductById ignores inherited properties', async (t) => {
    const updates = Object.create({
        name: 'Inherited name',
        storeName: 'Inherited store',
    });

    updates.notes = 'Updated notes';

    mockProduct.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.updateProductById(PRODUCT_ID, updates);

    assert.deepEqual(
        mockProduct.findByIdAndUpdate.mock.calls[0].arguments,
        [
            PRODUCT_ID,
            { $set: { notes: 'Updated notes' } },
            updateOptions,
        ]
    );
});

test('updateProductById ignores all unsupported fields', async (t) => {
    const updates = {
        userId: 'another-user',
        documents: [],
        createdAt: new Date(),
        $unset: { name: 1 },
    };

    mockProduct.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.updateProductById(PRODUCT_ID, updates);

    assert.deepEqual(
        mockProduct.findByIdAndUpdate.mock.calls[0].arguments,
        [
            PRODUCT_ID,
            { $set: {} },
            updateOptions,
        ]
    );
});

test('updateProductById handles an empty update object', async (t) => {
    const product = {
        _id: PRODUCT_ID,
        ...productData,
    };

    mockProduct.findByIdAndUpdate = t.mock.fn(async () => product);

    const result = await repository.updateProductById(
        PRODUCT_ID,
        {}
    );

    assert.deepEqual(
        mockProduct.findByIdAndUpdate.mock.calls[0].arguments,
        [
            PRODUCT_ID,
            { $set: {} },
            updateOptions,
        ]
    );

    assert.equal(result, product);
});


test('deleteProductAndReturnDocument returns the deleted product with its documents', async (t) => {
    const product = {
        _id: PRODUCT_ID,
        ...productData,
        documents: [
            {
                _id: DOCUMENT_ID,
                ...documentData,
            },
        ],
    };

    mockProduct.findByIdAndDelete = t.mock.fn(
        async () => product
    );

    const result = await repository.deleteProductAndReturnDocument(
        PRODUCT_ID
    );

    assert.equal(mockProduct.findByIdAndDelete.mock.callCount(), 1);

    assert.deepEqual(
        mockProduct.findByIdAndDelete.mock.calls[0].arguments,
        [PRODUCT_ID]
    );

    assert.equal(result, product);
    assert.deepEqual(result.documents, product.documents);
});

test('deleteProductAndReturnDocument returns null when product does not exist', async (t) => {
    mockProduct.findByIdAndDelete = t.mock.fn(async () => null);

    const result = await repository.deleteProductAndReturnDocument(
        PRODUCT_ID
    );

    assert.equal(result, null);
});
test('deleteProductIfDocumentsUnchanged uses an atomic document check', async (t) => {
    const product = { _id: PRODUCT_ID };

    mockProduct.findOneAndDelete = t.mock.fn(async () => product);

    const result = await repository.deleteProductIfDocumentsUnchanged(
        PRODUCT_ID,
        [DOCUMENT_ID]
    );

    assert.deepEqual(
        mockProduct.findOneAndDelete.mock.calls[0].arguments,
        [{
            _id: PRODUCT_ID,
            documents: { $size: 1 },
            'documents._id': { $all: [DOCUMENT_ID] },
        }]
    );

    assert.equal(result, product);
});

test('deleteProductIfDocumentsUnchanged supports empty documents', async (t) => {
    mockProduct.findOneAndDelete = t.mock.fn(async () => ({}));

    await repository.deleteProductIfDocumentsUnchanged(PRODUCT_ID, []);

    assert.deepEqual(
        mockProduct.findOneAndDelete.mock.calls[0].arguments,
        [{
            _id: PRODUCT_ID,
            documents: { $size: 0 },
        }]
    );
});

test('deleteProductIfDocumentsUnchanged returns null on conflict', async (t) => {
    mockProduct.findOneAndDelete = t.mock.fn(async () => null);

    const result = await repository.deleteProductIfDocumentsUnchanged(
        PRODUCT_ID,
        [DOCUMENT_ID]
    );

    assert.equal(result, null);
});

test('isStorageFileReferenced checks storageId and legacy filePath', async (t) => {
    const storageId = 'receipt-storage-id';

    mockProduct.exists = t.mock.fn(async () => ({ _id: PRODUCT_ID }));

    assert.equal(
        await repository.isStorageFileReferenced(storageId),
        true
    );

    assert.deepEqual(
        mockProduct.exists.mock.calls[0].arguments,
        [{
            $or: [
                { 'documents.storageId': storageId },
                { 'documents.filePath': storageId },
            ],
        }]
    );
});

test('isStorageFileReferenced returns false for unreferenced files', async (t) => {
    mockProduct.exists = t.mock.fn(async () => null);

    assert.equal(
        await repository.isStorageFileReferenced('unused-file'),
        false
    );
});

test('isStorageFileReferenced propagates database errors', async (t) => {
    const error = new Error('Database unavailable');

    mockProduct.exists = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.isStorageFileReferenced('receipt-storage-id'),
        receivedError => receivedError === error
    );
});
