
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Product = require('../../../src/models/product.model');
const repo = require('../../../src/repositories/product.repository');

const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;
const MAX_DOCUMENTS = 5;

let owner;
let otherUser;

const id = () => new mongoose.Types.ObjectId();

const productData = (overrides = {}) => ({
    userId: owner._id,
    name: 'Laptop',
    purchaseDate: new Date('2040-01-01T00:00:00Z'),
    warrantyEndDate: new Date('2041-01-01T00:00:00Z'),
    storeName: 'Test Store',
    notes: 'Test notes',
    ...overrides,
});

const documentData = (number = 1) => ({
    fileName: `receipt-${number}.pdf`,
    filePath: `/test/receipt-${number}.pdf`,
    storageId: `storage-${number}`,
    mimeType: 'application/pdf',
    type: 'Receipt',
});

const createDocuments = count =>
    Array.from({ length: count }, (_, i) => documentData(i + 1));

const create = overrides =>
    repo.createProduct(productData(overrides));

const read = product =>
    Product.findById(product._id);

const sortedIds = products =>
    products.map(product => String(product._id)).sort();

before(async () => {
    const uri = process.env.WATCHDOG_TEST_MONGO_URI;

    assert.ok(
        uri && /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/.test(uri),
        'A local WATCHDOG_TEST_MONGO_URI is required'
    );

    assert.equal(mongoose.connection.readyState, 0);

    await mongoose.connect(uri, {
        dbName,
        serverSelectionTimeoutMS: 5000,
    });

    assert.equal(mongoose.connection.name, dbName);

    await User.init();
    await Product.init();

    const passwordHash = '$2b$10$' + 'a'.repeat(53);

    owner = await User.create({
        name: 'Owner',
        email: 'owner@example.test',
        passwordHash,
    });

    otherUser = await User.create({
        name: 'Other User',
        email: 'other@example.test',
        passwordHash,
    });
});

beforeEach(async () => {
    assert.equal(mongoose.connection.name, dbName);
    await Product.deleteMany({});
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
        await mongoose.disconnect();
    }
});

test('createProduct persists product data and documents', async () => {
    const product = await create({
        documents: [documentData()],
    });

    const saved = await read(product);

    assert.ok(saved);
    assert.equal(saved.name, 'Laptop');
    assert.equal(String(saved.userId), String(owner._id));
    assert.equal(saved.storeName, 'Test Store');
    assert.equal(saved.notes, 'Test notes');
    assert.equal(saved.documents.length, 1);
    assert.equal(saved.documents[0].storageId, 'storage-1');
    assert.ok(saved.documents[0]._id);
    assert.ok(saved.documents[0].uploadedAt);
});

test('createProduct rejects missing required fields', async () => {
    for (const field of [
        'userId',
        'name',
        'purchaseDate',
        'warrantyEndDate',
    ]) {
        await assert.rejects(
            () => create({ [field]: undefined }),
            { name: 'ValidationError' }
        );
    }

    assert.equal(await Product.countDocuments(), 0);
});

test('createProduct enforces the document limit', async () => {
    const product = await create({
        documents: createDocuments(MAX_DOCUMENTS),
    });

    assert.equal(product.documents.length, MAX_DOCUMENTS);

    await assert.rejects(
        () => create({
            documents: createDocuments(MAX_DOCUMENTS + 1),
        }),
        { name: 'ValidationError' }
    );

    assert.equal(await Product.countDocuments(), 1);
});

test('createProduct rejects invalid document data', async () => {
    const invalidDocuments = [
        { ...documentData(), fileName: undefined },
        { ...documentData(), filePath: undefined },
        { ...documentData(), mimeType: 'application/exe' },
        { ...documentData(), type: 'InvalidType' },
    ];

    for (const document of invalidDocuments) {
        await assert.rejects(
            () => create({ documents: [document] }),
            { name: 'ValidationError' }
        );
    }

    assert.equal(await Product.countDocuments(), 0);
});

test('findProductById returns persisted product or null', async () => {
    const product = await create();

    const found = await repo.findProductById(product._id);

    assert.equal(String(found._id), String(product._id));
    assert.equal(found.name, product.name);
    assert.equal(await repo.findProductById(id()), null);
});

test('findUserProducts isolates users and sorts by warranty date', async () => {
    const late = await create({
        warrantyEndDate: new Date('2042-01-01Z'),
    });

    const early = await create({
        warrantyEndDate: new Date('2040-06-01Z'),
    });

    const middle = await create({
        warrantyEndDate: new Date('2041-01-01Z'),
    });

    await create({
        userId: otherUser._id,
        warrantyEndDate: new Date('2040-03-01Z'),
    });

    const products = await repo.findUserProducts(owner._id);

    assert.deepEqual(
        products.map(product => String(product._id)),
        [early, middle, late].map(product => String(product._id))
    );

    assert.deepEqual(await repo.findUserProducts(id()), []);
});

test('updateProductById persists only allowed fields', async () => {
    const product = await create({
        documents: [documentData()],
    });

    const purchaseDate = new Date('2040-02-01Z');
    const warrantyEndDate = new Date('2042-02-01Z');

    const updated = await repo.updateProductById(product._id, {
        name: 'Updated Laptop',
        purchaseDate,
        warrantyEndDate,
        storeName: 'Updated Store',
        notes: 'Updated notes',
        userId: otherUser._id,
        documents: [],
    });

    const saved = await read(product);

    assert.equal(updated.name, 'Updated Laptop');
    assert.equal(saved.name, 'Updated Laptop');
    assert.equal(saved.storeName, 'Updated Store');
    assert.equal(saved.notes, 'Updated notes');
    assert.equal(saved.purchaseDate.getTime(), purchaseDate.getTime());
    assert.equal(saved.warrantyEndDate.getTime(), warrantyEndDate.getTime());
    assert.equal(String(saved.userId), String(owner._id));
    assert.equal(saved.documents.length, 1);
});

test('updateProductById validates updates and handles missing IDs', async () => {
    const product = await create();

    await assert.rejects(
        () => repo.updateProductById(product._id, { name: '' }),
        { name: 'ValidationError' }
    );

    assert.equal((await read(product)).name, product.name);

    assert.equal(
        await repo.updateProductById(id(), { name: 'Missing' }),
        null
    );
});

test('updateProductById with unsupported fields preserves product data', async () => {
    const product = await create({
        documents: [documentData()],
    });

    await repo.updateProductById(product._id, {
        userId: otherUser._id,
        documents: [],
    });

    const saved = await read(product);

    assert.equal(String(saved.userId), String(owner._id));
    assert.equal(saved.documents.length, 1);
    assert.equal(saved.name, product.name);
});

test('addProductDocuments adds documents up to the limit', async () => {
    const product = await create({
        documents: createDocuments(4),
    });

    const updated = await repo.addProductDocuments(
        product._id,
        [documentData(5)]
    );

    assert.equal(updated.documents.length, MAX_DOCUMENTS);

    const saved = await read(product);

    assert.equal(saved.documents.length, MAX_DOCUMENTS);
    assert.equal(saved.documents[4].storageId, 'storage-5');
});

test('addProductDocuments rejects an entire batch exceeding the limit', async () => {
    const product = await create({
        documents: createDocuments(4),
    });

    const result = await repo.addProductDocuments(
        product._id,
        [documentData(5), documentData(6)]
    );

    assert.equal(result, null);

    const saved = await read(product);

    assert.deepEqual(
        saved.documents.map(document => document.storageId),
        ['storage-1', 'storage-2', 'storage-3', 'storage-4']
    );
});

test('addProductDocuments validates new documents', async () => {
    const product = await create();

    await assert.rejects(
        () => repo.addProductDocuments(product._id, [
            {
                ...documentData(),
                mimeType: 'application/exe',
            },
        ]),
        { name: 'ValidationError' }
    );

    assert.equal((await read(product)).documents.length, 0);
});

test('addProductDocuments returns null for a missing product', async () => {
    assert.equal(
        await repo.addProductDocuments(id(), [documentData()]),
        null
    );
});

test('concurrent document additions cannot exceed the limit', async () => {
    const product = await create({
        documents: createDocuments(4),
    });

    const results = await Promise.all([
        repo.addProductDocuments(product._id, [documentData(5)]),
        repo.addProductDocuments(product._id, [documentData(6)]),
    ]);

    assert.equal(
        results.filter(result => result !== null).length,
        1
    );

    assert.equal(
        results.filter(result => result === null).length,
        1
    );

    const saved = await read(product);

    assert.equal(saved.documents.length, MAX_DOCUMENTS);

    const storageIds = saved.documents.map(
        document => document.storageId
    );

    for (let i = 1; i <= 4; i++) {
        assert.ok(storageIds.includes(`storage-${i}`));
    }

    assert.equal(
        storageIds.filter(storageId =>
            ['storage-5', 'storage-6'].includes(storageId)
        ).length,
        1
    );
});

test('removeProductDocument returns removed metadata and preserves other documents', async () => {
    const product = await create({
        documents: createDocuments(3),
    });

    const target = product.documents[1];

    const result = await repo.removeProductDocument(
        product._id,
        target._id
    );

    assert.ok(result);
    assert.equal(
        String(result.removedDocument._id),
        String(target._id)
    );
    assert.equal(result.removedDocument.storageId, 'storage-2');
    assert.equal(result.removedDocument.filePath, target.filePath);
    assert.equal(result.updatedProduct.documents.length, 2);

    const saved = await read(product);

    assert.deepEqual(
        saved.documents.map(document => document.storageId),
        ['storage-1', 'storage-3']
    );
});

test('removeProductDocument handles missing products and documents', async () => {
    const product = await create({
        documents: [documentData()],
    });

    assert.equal(
        await repo.removeProductDocument(id(), id()),
        null
    );

    assert.equal(
        await repo.removeProductDocument(product._id, id()),
        null
    );

    assert.equal((await read(product)).documents.length, 1);
});

test('concurrent removal of the same document succeeds only once', async () => {
    const product = await create({
        documents: createDocuments(2),
    });

    const target = product.documents[0];

    const results = await Promise.all([
        repo.removeProductDocument(product._id, target._id),
        repo.removeProductDocument(product._id, target._id),
    ]);

    const successful = results.filter(result => result !== null);

    assert.equal(successful.length, 1);
    assert.equal(successful[0].removedDocument.storageId, 'storage-1');

    const saved = await read(product);

    assert.deepEqual(
        saved.documents.map(document => document.storageId),
        ['storage-2']
    );
});

test('concurrent removal of different documents preserves both removals', async () => {
    const product = await create({
        documents: createDocuments(3),
    });

    const results = await Promise.all([
        repo.removeProductDocument(
            product._id,
            product.documents[0]._id
        ),
        repo.removeProductDocument(
            product._id,
            product.documents[1]._id
        ),
    ]);

    assert.ok(results.every(result => result !== null));

    assert.deepEqual(
        results.map(result => result.removedDocument.storageId).sort(),
        ['storage-1', 'storage-2']
    );

    const saved = await read(product);

    assert.deepEqual(
        saved.documents.map(document => document.storageId),
        ['storage-3']
    );
});

test('deleteProductById deletes only the requested product', async () => {
    const product = await create();
    const unrelated = await create({ userId: otherUser._id });

    assert.equal(await repo.deleteProductById(product._id), true);
    assert.equal(await read(product), null);
    assert.ok(await read(unrelated));
    assert.equal(await repo.deleteProductById(product._id), false);
});

test('warranty queries include date boundaries and exclude outside dates', async () => {
    const start = new Date('2041-06-10T00:00:00Z');
    const end = new Date('2041-06-20T00:00:00Z');

    await create({
        warrantyEndDate: new Date(start.getTime() - 1),
    });

    const atStart = await create({
        warrantyEndDate: start,
    });

    const inside = await create({
        warrantyEndDate: new Date('2041-06-15T00:00:00Z'),
        userId: otherUser._id,
    });

    const atEnd = await create({
        warrantyEndDate: end,
    });

    await create({
        warrantyEndDate: new Date(end.getTime() + 1),
    });

    const beforeQueries = await Product.find({})
        .sort({ _id: 1 }).lean();

    const results = await repo.findProductsWarrantyEndingBetween(
        start,
        end
    );

    assert.deepEqual(
        sortedIds(results),
        sortedIds([atStart, inside, atEnd])
    );

    const exact = await repo.findProductsWarrantyEndingBetween(
        start,
        start
    );

    assert.deepEqual(sortedIds(exact), sortedIds([atStart]));

    const afterQueries = await Product.find({})
        .sort({ _id: 1 }).lean();

    assert.deepEqual(afterQueries, beforeQueries);
});

test('warranty queries return an empty array when no matches exist', async () => {
    assert.deepEqual(
        await repo.findProductsWarrantyEndingBetween(
            new Date('2041-01-01Z'),
            new Date('2041-02-01Z')
        ),
        []
    );
});

test('product collection contains required indexes', async () => {
    const indexes = await Product.collection.indexes();

    const requiredIndexes = [
        { userId: 1, warrantyEndDate: 1 },
        { warrantyEndDate: 1 },
    ];

    for (const requiredIndex of requiredIndexes) {
        const exists = indexes.some(index =>
            JSON.stringify(Object.entries(index.key)) ===
            JSON.stringify(Object.entries(requiredIndex))
        );

        assert.ok(
            exists,
            `Missing required index: ${JSON.stringify(requiredIndex)}`
        );
    }
});

test('deleteProductAndReturnDocument returns deleted product metadata', async () => {
    const product = await create({
        documents: createDocuments(2),
    });

    const unrelated = await create({
        userId: otherUser._id,
    });

    const deleted = await repo.deleteProductAndReturnDocument(product._id);

    assert.equal(String(deleted._id), String(product._id));

    assert.deepEqual(
        deleted.documents.map(doc => doc.storageId),
        ['storage-1', 'storage-2']
    );

    assert.equal(await read(product), null);
    assert.ok(await read(unrelated));

    assert.equal(
        await repo.deleteProductAndReturnDocument(product._id),
        null
    );
});


test('findAccessibleProductIds excludes foreign and deleted products', async () => {
    const owned = await create({});
    const second = await create({});
    const foreign = await create({ userId: otherUser._id });
    const deleted = await create({});

    await repo.deleteProductById(deleted._id);

    const candidates = [
        owned._id,
        second._id,
        foreign._id,
        deleted._id
    ].map(String);

    const lookup = async () => (
        await repo.findAccessibleProductIds(
            String(owner._id),
            candidates
        )
    ).map(String).sort();

    assert.deepEqual(
        await lookup(),
        [owned._id, second._id].map(String).sort()
    );

    await repo.deleteProductById(owned._id);

    assert.deepEqual(
        await lookup(),
        [String(second._id)]
    );

    assert.deepEqual(
        await repo.findAccessibleProductIds(String(owner._id), []),
        []
    );
});
