const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { connectDatabase } = require('../../../src/config/db');
const User = require('../../../src/models/User.model');

const DATABASE_NAME = `watchdog_test_user_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

before(async () => {
  await connectDatabase(MONGO_URI);
  await User.init();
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

test('connects to isolated MongoDB database for User tests', async () => {
  assert.equal(mongoose.connection.readyState, 1);
  assert.equal(mongoose.connection.name, DATABASE_NAME);
});

test('creates user, hides secrets by default, and reveals them only with +select', async () => {
  const created = await User.create({
    name: 'איילה ביטון',
    email: 'Ayala@Example.com',
    passwordHash: '$2a$12$secretHashValue',
    resetPasswordToken: 'resetTokenHash',
  });

  const defaultDoc = await User.findById(created._id);
  assert.equal(defaultDoc.email, 'ayala@example.com');
  assert.equal(defaultDoc.passwordHash, undefined);
  assert.equal(defaultDoc.resetPasswordToken, undefined);

  const withSecrets = await User.findById(created._id).select('+passwordHash +resetPasswordToken');
  assert.equal(withSecrets.passwordHash, '$2a$12$secretHashValue');
  assert.equal(withSecrets.resetPasswordToken, 'resetTokenHash');

  const json = withSecrets.toJSON();
  assert.equal(json.passwordHash, undefined);
  assert.equal(json.resetPasswordToken, undefined);
});

test('enforces unique email index with error 11000', async () => {
  await User.create({
    name: 'User One',
    email: 'duplicate@example.com',
    passwordHash: 'hash1',
  });

  await assert.rejects(
    User.create({
      name: 'User Two',
      email: 'DUPLICATE@example.com',
      passwordHash: 'hash2',
    }),
    (err) => err.code === 11000
  );
});

test('allows multiple users with null token fields via sparse indexes', async () => {
  await User.create([
    { name: 'A', email: 'sparse1@example.com', passwordHash: 'h1' },
    { name: 'B', email: 'sparse2@example.com', passwordHash: 'h2' },
  ]);

  const count = await User.countDocuments({
    email: { $in: ['sparse1@example.com', 'sparse2@example.com'] },
  });
  assert.equal(count, 2);
});