
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const DATABASE_NAME = `watchdog_seed_test_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

const SEED_PATH = path.resolve(__dirname, '../../scripts/seed.js');

const runSeed = (overrides = {}) =>
  spawnSync(process.execPath, [SEED_PATH], {
    encoding: 'utf8',
    timeout: 60000,
    env: {
      ...process.env,
      NODE_ENV: 'development',
      SEED_DATABASE_NAME: DATABASE_NAME,
      ...overrides,
    },
  });

const getCounts = async () => ({
  users: await mongoose.connection.collection('users').countDocuments(),
  products: await mongoose.connection.collection('products').countDocuments(),
  notifications: await mongoose.connection.collection('notifications').countDocuments(),
});

before(async () => {
  await mongoose.connect(MONGO_URI);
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

test('creates the expected seed data', async () => {
  const result = runSeed();

  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Seed completed successfully/);

  assert.deepEqual(await getCounts(), {
    users: 1,
    products: 2,
    notifications: 2,
  });
});

test('does not create duplicates when executed again', async () => {
  const beforeCounts = await getCounts();

  const result = runSeed();

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(await getCounts(), beforeCounts);
});

test('creates a demo user with a hashed password', async () => {
  const user = await mongoose.connection
    .collection('users')
    .findOne({ email: 'demo@example.com' });

  assert.ok(user);
  assert.equal(user.emailNotificationsEnabled, false);
  assert.notEqual(user.passwordHash, 'DemoPassword123!');

  assert.ok(
    await bcrypt.compare('DemoPassword123!', user.passwordHash)
  );
});

test('links all products and notifications to existing entities', async () => {
  const db = mongoose.connection;

  const products = await db.collection('products').find().toArray();
  const notifications = await db.collection('notifications').find().toArray();

  for (const product of products) {
    const user = await db.collection('users').findOne({
      _id: product.userId,
    });

    assert.ok(user);
  }

  for (const notification of notifications) {
    const user = await db.collection('users').findOne({
      _id: notification.userId,
    });

    const product = await db.collection('products').findOne({
      _id: notification.relatedEntityId,
    });

    assert.ok(user);
    assert.ok(product);
    assert.equal(notification.relatedEntityType, 'Product');
    assert.ok(product.userId.equals(notification.userId));
  }
});

test('preserves existing data when executed again', async () => {
  const users = mongoose.connection.collection('users');

  const existingUser = {
    name: 'Existing Test User',
    email: 'existing@example.com',
    passwordHash: await bcrypt.hash('TestPassword123!', 12),
    emailNotificationsEnabled: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const { insertedId } = await users.insertOne(existingUser);

  const beforeCounts = await getCounts();

  const result = runSeed();

  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(await getCounts(), beforeCounts);

  const saved = await users.findOne({ _id: insertedId });

  assert.ok(saved);
  assert.equal(saved.name, existingUser.name);
  assert.equal(saved.passwordHash, existingUser.passwordHash);
});

test('rejects execution in production', async () => {
  const beforeCounts = await getCounts();

  const result = runSeed({
    NODE_ENV: 'production',
    JWT_SECRET: 'temporary-test-secret',
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Seed is allowed only in development/);
  assert.deepEqual(await getCounts(), beforeCounts);
});

test('rejects an invalid database name', () => {
  const result = runSeed({
    SEED_DATABASE_NAME: `${DATABASE_NAME}_invalid.name`,
  });

  assert.equal(result.status, 1);
  assert.match(result.stderr, /Invalid seed database name/);
});
