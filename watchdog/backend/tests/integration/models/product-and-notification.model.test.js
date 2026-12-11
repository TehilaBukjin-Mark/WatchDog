const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Product = require('../../../src/models/product.model');
const Notification = require('../../../src/models/notification.model');

const baseUri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017';
const dbName = `watchdog_test_wave1_1_2_${Date.now()}_${process.pid}`;

describe('Product & Notification Models - MongoDB Integration (Issue 1.2)', () => {
  let owner;

  before(async () => {
    await mongoose.connect(baseUri, { dbName });
    await Promise.all([User.init(), Product.init(), Notification.init()]);
  });

  beforeEach(async () => {
    await Promise.all([
      User.deleteMany({}),
      Product.deleteMany({}),
      Notification.deleteMany({}),
    ]);

    owner = await User.create({
      name: 'Ayala Biton',
      email: 'ayala.wave1@example.com',
      passwordHash: '$2a$12$hashedpasswordvalue1234567890',
    });
  });

  after(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('creates real MongoDB indexes for products and notifications (including unique sparse dedupKey & 7d TTL)', async () => {
    const productIndexes = await Product.collection.indexes();
    const notificationIndexes = await Notification.collection.indexes();

    assert.ok(
      productIndexes.some(
        (idx) => idx.key.userId === 1 && idx.key.warrantyEndDate === 1
      )
    );
    assert.ok(productIndexes.some((idx) => idx.key.warrantyEndDate === 1));

    const dedupIdx = notificationIndexes.find((idx) => idx.key.dedupKey === 1);
    assert.ok(dedupIdx);
    assert.equal(dedupIdx.unique, true);
    assert.equal(dedupIdx.sparse, true);

    const ttlIdx = notificationIndexes.find((idx) => idx.key.createdAt === 1);
    assert.ok(ttlIdx);
    assert.equal(ttlIdx.expireAfterSeconds, 604800);
  });

  it('persists Product with up to 5 documents, populates userId, and rejects a 6th document', async () => {
    const docs = Array.from({ length: 5 }, (_, i) => ({
      fileName: `receipt-${i + 1}.pdf`,
      filePath: `https://example.com/files/receipt-${i + 1}.pdf`,
      mimeType: 'application/pdf',
      type: 'Receipt',
    }));

    const created = await Product.create({
      userId: owner._id,
      name: 'Dyson V15',
      purchaseDate: new Date('2026-02-01T00:00:00.000Z'),
      warrantyEndDate: new Date('2028-02-01T00:00:00.000Z'),
      storeName: 'Bug',
      documents: docs,
    });

    const populated = await Product.findById(created._id).populate(
      'userId',
      'name email'
    );
    assert.equal(populated.documents.length, 5);
    assert.equal(populated.userId.email, 'ayala.wave1@example.com');

    await assert.rejects(
      () =>
        Product.create({
          userId: owner._id,
          name: 'Overflow Product',
          purchaseDate: new Date('2026-02-01T00:00:00.000Z'),
          warrantyEndDate: new Date('2027-02-01T00:00:00.000Z'),
          documents: [
            ...docs,
            {
              fileName: 'extra.png',
              filePath: 'https://example.com/files/extra.png',
              mimeType: 'image/png',
              type: 'ProductImage',
            },
          ],
        }),
      (err) => err.name === 'ValidationError'
    );
  });

  it('enforces unique dedupKey in MongoDB while allowing multiple notifications without dedupKey', async () => {
    const dedupKey = `billing:sub123:${owner._id}:2026-12-11`;

    await Notification.create({
      userId: owner._id,
      type: 'SubscriptionBilling',
      title: 'Billing tomorrow',
      message: 'Spotify will be charged tomorrow.',
      dedupKey,
    });

    await assert.rejects(
      () =>
        Notification.create({
          userId: owner._id,
          type: 'SubscriptionBilling',
          title: 'Duplicate billing tomorrow',
          message: 'Spotify will be charged tomorrow.',
          dedupKey,
        }),
      (err) => err.code === 11000
    );

    const n1 = await Notification.create({
      userId: owner._id,
      type: 'SharedUpdate',
      title: 'Shared update 1',
      message: 'Price updated.',
    });
    const n2 = await Notification.create({
      userId: owner._id,
      type: 'SharedUpdate',
      title: 'Shared update 2',
      message: 'Frequency updated.',
    });

    assert.ok(n1._id);
    assert.ok(n2._id);
  });
});