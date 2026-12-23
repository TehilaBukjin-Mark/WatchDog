
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const { connectDatabase } = require('../../../src/config/db');
const Notification = require('../../../src/models/notification.model');

const DATABASE_NAME = `watchdog_test_notification_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

const TTL_SECONDS = 7 * 24 * 60 * 60;
const TTL_TIMEOUT_MS = 180000;
const POLL_INTERVAL_MS = 1000;

const createValidNotification = (overrides = {}) => ({
  userId: new mongoose.Types.ObjectId(),
  type: 'WarrantyExpiring',
  title: 'Warranty reminder',
  message: 'Your warranty is about to expire',
  ...overrides,
});

before(async () => {
  await connectDatabase(MONGO_URI);
  await Notification.init();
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

test('creates and retrieves a notification from MongoDB', async () => {
  const notification = await Notification.create(
    createValidNotification()
  );

  const saved = await Notification.findById(notification._id);

  assert.ok(saved);
  assert.equal(saved.title, notification.title);
  assert.equal(saved.message, notification.message);
  assert.ok(saved.userId.equals(notification.userId));
  assert.equal(saved.emailSent, false);
  assert.equal(saved.isRead, false);
  assert.ok(saved.createdAt instanceof Date);
  assert.equal(saved.updatedAt, undefined);
});

test('retrieves notifications belonging to a specific user', async () => {
  const userId = new mongoose.Types.ObjectId();

  await Notification.create([
    createValidNotification({ userId }),
    createValidNotification({ userId }),
    createValidNotification(),
  ]);

  const notifications = await Notification.find({ userId });

  assert.equal(notifications.length, 2);

  assert.ok(
    notifications.every(
      (notification) => notification.userId.equals(userId)
    )
  );
});

test('persists related entity fields correctly', async () => {
  const relatedEntityId = new mongoose.Types.ObjectId();

  const notification = await Notification.create(
    createValidNotification({
      relatedEntityId,
      relatedEntityType: 'Product',
    })
  );

  const saved = await Notification.findById(notification._id);

  assert.ok(saved.relatedEntityId.equals(relatedEntityId));
  assert.equal(saved.relatedEntityType, 'Product');
});

test('rejects incomplete related entity fields without persisting', async () => {
  const notificationId = new mongoose.Types.ObjectId();

  await assert.rejects(
    Notification.create(
      createValidNotification({
        _id: notificationId,
        relatedEntityId: new mongoose.Types.ObjectId(),
      })
    ),
    { name: 'ValidationError' }
  );

  const saved = await Notification.findById(notificationId);

  assert.equal(saved, null);
});

test('creates exactly the required indexes in MongoDB', async () => {
  const indexes = await Notification.collection.indexes();

  const customIndexes = indexes.filter(
    (index) => index.name !== '_id_'
  );

  assert.equal(customIndexes.length, 3);
});

test('creates the user and creation date compound index', async () => {
  const indexes = await Notification.collection.indexes();

  assert.ok(
    indexes.some(
      (index) =>
        JSON.stringify(index.key) ===
        JSON.stringify({ userId: 1, createdAt: -1 })
    )
  );
});

test('creates a unique sparse dedupKey index', async () => {
  const indexes = await Notification.collection.indexes();

  const index = indexes.find(
    (item) =>
      JSON.stringify(item.key) ===
      JSON.stringify({ dedupKey: 1 })
  );

  assert.ok(index);
  assert.equal(index.unique, true);
  assert.equal(index.sparse, true);
});

test('creates a TTL index of exactly seven days', async () => {
  const indexes = await Notification.collection.indexes();

  const index = indexes.find(
    (item) =>
      JSON.stringify(item.key) ===
      JSON.stringify({ createdAt: 1 })
  );

  assert.ok(index);
  assert.equal(index.expireAfterSeconds, TTL_SECONDS);
});

test('rejects duplicate dedupKey values with error 11000', async () => {
  const dedupKey = randomUUID();

  await Notification.create(
    createValidNotification({ dedupKey })
  );

  await assert.rejects(
    Notification.create(
      createValidNotification({ dedupKey })
    ),
    (error) => error.code === 11000
  );

  assert.equal(
    await Notification.countDocuments({ dedupKey }),
    1
  );
});

test('allows multiple notifications without dedupKey', async () => {
  const userId = new mongoose.Types.ObjectId();

  await Notification.create([
    createValidNotification({ userId }),
    createValidNotification({ userId }),
  ]);

  const count = await Notification.countDocuments({
    userId,
    dedupKey: { $exists: false },
  });

  assert.equal(count, 2);
});

test('allows notifications with different dedupKey values', async () => {
  const firstKey = randomUUID();
  const secondKey = randomUUID();

  await Notification.create([
    createValidNotification({ dedupKey: firstKey }),
    createValidNotification({ dedupKey: secondKey }),
  ]);

  const count = await Notification.countDocuments({
    dedupKey: { $in: [firstKey, secondKey] },
  });

  assert.equal(count, 2);
});

test('prevents duplicate dedupKey during concurrent inserts', async () => {
  const dedupKey = randomUUID();

  const results = await Promise.allSettled([
    Notification.create(
      createValidNotification({ dedupKey })
    ),
    Notification.create(
      createValidNotification({ dedupKey })
    ),
  ]);

  const fulfilled = results.filter(
    (result) => result.status === 'fulfilled'
  );

  const rejected = results.filter(
    (result) => result.status === 'rejected'
  );

  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.equal(rejected[0].reason.code, 11000);

  assert.equal(
    await Notification.countDocuments({ dedupKey }),
    1
  );
});

test(
  'automatically deletes expired notifications and preserves valid notifications',
  { timeout: TTL_TIMEOUT_MS + 10000 },
  async () => {
    const expiredDate = new Date(
      Date.now() - (TTL_SECONDS + 86400) * 1000
    );

    const expired = await Notification.create(
      createValidNotification({
        createdAt: expiredDate,
      })
    );

    const valid = await Notification.create(
      createValidNotification()
    );

    assert.equal(
      expired.createdAt.getTime(),
      expiredDate.getTime()
    );

    const deadline = Date.now() + TTL_TIMEOUT_MS;

    let expiredExists = await Notification.exists({
      _id: expired._id,
    });

    while (expiredExists && Date.now() < deadline) {
      await new Promise((resolve) =>
        setTimeout(resolve, POLL_INTERVAL_MS)
      );

      expiredExists = await Notification.exists({
        _id: expired._id,
      });
    }

    assert.equal(
      expiredExists,
      null,
      'MongoDB TTL monitor did not delete the expired notification'
    );

    const validExists = await Notification.exists({
      _id: valid._id,
    });

    assert.ok(
      validExists,
      'A notification that has not expired was deleted'
    );
  }
);
