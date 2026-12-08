
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const { connectDatabase } = require('../../../src/config/db');
const Product = require('../../../src/models/product.model');

const DATABASE_NAME = `watchdog_test_product_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

const createValidProduct = (overrides = {}) => ({
  userId: new mongoose.Types.ObjectId(),
  name: 'Test Laptop',
  purchaseDate: new Date('2025-01-01'),
  warrantyEndDate: new Date('2028-01-01'),
  ...overrides,
});

const createValidDocument = (overrides = {}) => ({
  fileName: 'receipt.pdf',
  filePath: '/test/receipt.pdf',
  mimeType: 'application/pdf',
  type: 'Receipt',
  ...overrides,
});

before(async () => {
  await connectDatabase(MONGO_URI);
  await Product.init();
});

after(async () => {
  try {
    if (
      mongoose.connection.readyState === 1 &&
      mongoose.connection.name === DATABASE_NAME
    ) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
});

test('connects to a real isolated MongoDB database', async () => {
  assert.equal(mongoose.connection.readyState, 1);
  assert.equal(mongoose.connection.name, DATABASE_NAME);

  const result = await mongoose.connection.db.command({
    ping: 1,
  });

  assert.equal(result.ok, 1);
});

test('creates and retrieves a product from MongoDB', async () => {
  const product = await Product.create(createValidProduct());

  const saved = await Product.findById(product._id);

  assert.ok(saved);
  assert.equal(saved.name, product.name);
  assert.equal(saved.userId.toString(), product.userId.toString());
  assert.equal(
    saved.warrantyEndDate.getTime(),
    product.warrantyEndDate.getTime()
  );
});

test('retrieves products belonging to a specific user', async () => {
  const userId = new mongoose.Types.ObjectId();

  await Product.create([
    createValidProduct({ userId }),
    createValidProduct({ userId }),
    createValidProduct(),
  ]);

  const products = await Product.find({ userId });

  assert.equal(products.length, 2);

  assert.ok(
    products.every(
      (product) => product.userId.equals(userId)
    )
  );
});

test('persists embedded documents in MongoDB', async () => {
  const product = await Product.create(
    createValidProduct({
      documents: [createValidDocument()],
    })
  );

  const saved = await Product.findById(product._id);

  assert.equal(saved.documents.length, 1);
  assert.equal(saved.documents[0].fileName, 'receipt.pdf');
  assert.equal(saved.documents[0].mimeType, 'application/pdf');
  assert.ok(saved.documents[0]._id);
  assert.ok(saved.documents[0].uploadedAt instanceof Date);
});

test('persists a product with exactly five documents', async () => {
  const documents = Array.from({ length: 5 }, (_, index) =>
    createValidDocument({
      fileName: `receipt-${index}.pdf`,
    })
  );

  const product = await Product.create(
    createValidProduct({ documents })
  );

  const saved = await Product.findById(product._id);

  assert.equal(saved.documents.length, 5);
});

test('rejects a product with six documents without persisting it', async () => {
  const productId = new mongoose.Types.ObjectId();

  const documents = Array.from({ length: 6 }, () =>
    createValidDocument()
  );

  await assert.rejects(
    Product.create(
      createValidProduct({
        _id: productId,
        documents,
      })
    ),
    { name: 'ValidationError' }
  );

  const saved = await Product.findById(productId);

  assert.equal(saved, null);
});

test('persists and updates timestamps', async () => {
  const product = await Product.create(createValidProduct());

  const originalCreatedAt = product.createdAt.getTime();
  const originalUpdatedAt = product.updatedAt.getTime();

  await new Promise((resolve) => setTimeout(resolve, 20));

  product.name = 'Updated Laptop';
  await product.save();

  const saved = await Product.findById(product._id);

  assert.equal(saved.createdAt.getTime(), originalCreatedAt);
  assert.ok(saved.updatedAt.getTime() > originalUpdatedAt);
});

test('retains products with expired warranties', async () => {
  const product = await Product.create(
    createValidProduct({
      purchaseDate: new Date('2020-01-01'),
      warrantyEndDate: new Date('2021-01-01'),
    })
  );

  const saved = await Product.findById(product._id);

  assert.ok(saved);
  assert.ok(saved.warrantyEndDate < new Date());
});

test('creates the required indexes in MongoDB', async () => {
  const indexes = await Product.collection.indexes();

  assert.ok(
    indexes.some(
      (index) =>
        JSON.stringify(index.key) ===
        JSON.stringify({ userId: 1, warrantyEndDate: 1 })
    )
  );

  assert.ok(
    indexes.some(
      (index) =>
        JSON.stringify(index.key) ===
        JSON.stringify({ warrantyEndDate: 1 })
    )
  );
});

test('does not define a TTL index for products', async () => {
  const indexes = await Product.collection.indexes();

  assert.ok(
    indexes.every(
      (index) => index.expireAfterSeconds === undefined
    )
  );
});

test('supports pushing a document through an atomic update', async () => {
  const product = await Product.create(createValidProduct());

  await Product.updateOne(
    { _id: product._id },
    {
      $push: {
        documents: createValidDocument(),
      },
    },
    { runValidators: true }
  );

  const saved = await Product.findById(product._id);

  assert.equal(saved.documents.length, 1);
  assert.equal(saved.documents[0].fileName, 'receipt.pdf');
});
