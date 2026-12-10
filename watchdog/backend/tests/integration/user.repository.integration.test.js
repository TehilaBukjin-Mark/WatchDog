const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../src/models/user.model');
const repository = require('../../src/repositories/user.repository');

const MONGO_URI = 'mongodb://127.0.0.1:27017';
const DB_NAME = `watchdog_test_${randomUUID().replaceAll('-', '')}`;

const SECRET_FIELDS = [
  'passwordHash',
  'resetPasswordToken',
  'resetPasswordExpires',
  'emailVerificationToken',
  'emailVerificationExpires',
];

let connected = false;

// ==================== Database setup ====================

before(async () => {
  assert.equal(mongoose.connection.readyState, 0);

  await mongoose.connect(MONGO_URI, {
    dbName: DB_NAME,
    serverSelectionTimeoutMS: 5000,
  });

  connected = true;

  assert.equal(mongoose.connection.name, DB_NAME);

  // Ensure indexes exist before testing duplicate emails.
  await User.init();
});

after(async () => {
  if (!connected) return;

  try {
    assert.equal(mongoose.connection.name, DB_NAME);
    assert.ok(/^watchdog_test_[a-f0-9]{32}$/.test(DB_NAME));

    await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
});

// ==================== Helpers ====================

const createTestUser = async (overrides = {}) => {
  return repository.createUser({
    name: 'Test User',
    email: `${randomUUID()}@example.com`,
    passwordHash: 'test-password-hash',
    ...overrides,
  });
};

const assertNoSecrets = (user) => {
  for (const field of SECRET_FIELDS) {
    assert.equal(user[field], undefined);
  }
};

// ==================== createUser ====================

test('creates user with normalized email and default values', async () => {
  const user = await createTestUser({
    email: '  CREATE@EXAMPLE.COM  ',
  });

  assert.ok(user._id);
  assert.equal(user.email, 'create@example.com');
  assert.equal(user.emailNotificationsEnabled, true);
  assert.ok(user.createdAt);
  assert.ok(user.updatedAt);

  assertNoSecrets(user);

  const stored = await User.findById(user._id)
    .select('+passwordHash');

  assert.equal(stored.passwordHash, 'test-password-hash');
});

test('rejects duplicate normalized email', async () => {
  await createTestUser({
    email: 'duplicate@example.com',
  });

  await assert.rejects(
    () => createTestUser({
      email: '  DUPLICATE@EXAMPLE.COM  ',
    }),
    (error) => error.code === 11000
  );
});

test('rejects invalid user data', async () => {
  await assert.rejects(
    () => createTestUser({ email: 'invalid-email' }),
    (error) => error.name === 'ValidationError'
  );
});

// ==================== User lookups ====================

test('findUserById hides secrets by default', async () => {
  const user = await createTestUser({
    resetPasswordToken: 'reset-hash',
    resetPasswordExpires: new Date(Date.now() + 60000),
    emailVerificationToken: 'verification-hash',
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  const result = await repository.findUserById(user._id);

  assert.ok(result);
  assert.equal(result.email, user.email);
  assertNoSecrets(result);
});

test('findUserById includes secrets when requested', async () => {
  const user = await createTestUser({
    resetPasswordToken: 'reset-hash-id',
    resetPasswordExpires: new Date(Date.now() + 60000),
    emailVerificationToken: 'verify-hash-id',
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  const result = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(result.passwordHash, 'test-password-hash');
  assert.equal(result.resetPasswordToken, 'reset-hash-id');
  assert.equal(result.emailVerificationToken, 'verify-hash-id');
  assert.ok(result.resetPasswordExpires instanceof Date);
  assert.ok(result.emailVerificationExpires instanceof Date);

  assertNoSecrets(result.toJSON());
});

test('findUserByEmail normalizes email and hides secrets', async () => {
  const user = await createTestUser({
    email: 'lookup@example.com',
  });

  const result = await repository.findUserByEmail(
    '  LOOKUP@EXAMPLE.COM  '
  );

  assert.equal(result._id.toString(), user._id.toString());
  assertNoSecrets(result);
});

test('findUserByEmail includes secrets when requested', async () => {
  const user = await createTestUser();

  const result = await repository.findUserByEmail(
    user.email,
    { includeSecrets: true }
  );

  assert.equal(result.passwordHash, 'test-password-hash');
});

test('returns null for missing users', async () => {
  const missingId = new mongoose.Types.ObjectId();

  assert.equal(
    await repository.findUserById(missingId),
    null
  );

  assert.equal(
    await repository.findUserByEmail('missing@example.com'),
    null
  );
});

// ==================== Token lookups ====================

const tokenCases = [
  {
    method: 'findUserByResetTokenHash',
    tokenField: 'resetPasswordToken',
    expiryField: 'resetPasswordExpires',
  },
  {
    method: 'findUserByEmailVerificationHash',
    tokenField: 'emailVerificationToken',
    expiryField: 'emailVerificationExpires',
  },
];

for (const { method, tokenField, expiryField } of tokenCases) {
  test(`${method} returns user with valid token`, async () => {
    const token = randomUUID();

    const user = await createTestUser({
      [tokenField]: token,
      [expiryField]: new Date(Date.now() + 60000),
    });

    const result = await repository[method](token);

    assert.ok(result);
    assert.equal(result._id.toString(), user._id.toString());
    assert.equal(result[tokenField], token);
    assert.ok(result[expiryField] instanceof Date);
  });

  test(`${method} rejects expired token`, async () => {
    const token = randomUUID();

    await createTestUser({
      [tokenField]: token,
      [expiryField]: new Date(Date.now() - 60000),
    });

    assert.equal(await repository[method](token), null);
  });

  test(`${method} rejects token without expiration`, async () => {
    const token = randomUUID();

    await createTestUser({
      [tokenField]: token,
      [expiryField]: null,
    });

    assert.equal(await repository[method](token), null);
  });

  test(`${method} rejects missing and empty tokens`, async () => {
    for (const token of [randomUUID(), null, undefined, '']) {
      assert.equal(await repository[method](token), null);
    }
  });
}

// ==================== updateUserById ====================

test('updates user and preserves ID', async () => {
  const user = await createTestUser();

  const updated = await repository.updateUserById(user._id, {
    _id: new mongoose.Types.ObjectId(),
    name: 'Updated Name',
    email: '  UPDATED@EXAMPLE.COM  ',
    pendingEmail: '  PENDING@EXAMPLE.COM  ',
    emailNotificationsEnabled: false,
  });

  assert.equal(updated._id.toString(), user._id.toString());
  assert.equal(updated.name, 'Updated Name');
  assert.equal(updated.email, 'updated@example.com');
  assert.equal(updated.pendingEmail, 'pending@example.com');
  assert.equal(updated.emailNotificationsEnabled, false);

  assertNoSecrets(updated);

  const stored = await repository.findUserById(user._id);

  assert.equal(stored.email, 'updated@example.com');
  assert.equal(stored.name, 'Updated Name');
});

test('validates updated email', async () => {
  const user = await createTestUser();

  await assert.rejects(
    () => repository.updateUserById(user._id, {
      email: 'invalid-email',
    }),
    (error) => error.name === 'ValidationError'
  );

  const stored = await repository.findUserById(user._id);

  assert.equal(stored.email, user.email);
});

test('rejects duplicate email during update', async () => {
  const first = await createTestUser();
  const second = await createTestUser();

  await assert.rejects(
    () => repository.updateUserById(second._id, {
      email: first.email,
    }),
    (error) => error.code === 11000
  );
});

test('updates password hash and clears token fields', async () => {
  const user = await createTestUser({
    resetPasswordToken: 'token-to-clear',
    resetPasswordExpires: new Date(Date.now() + 60000),
  });

  const updated = await repository.updateUserById(user._id, {
    passwordHash: 'new-password-hash',
    resetPasswordToken: null,
    resetPasswordExpires: null,
  });

  assertNoSecrets(updated);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.passwordHash, 'new-password-hash');
  assert.equal(stored.resetPasswordToken, null);
  assert.equal(stored.resetPasswordExpires, null);

  assert.equal(
    await repository.findUserByResetTokenHash('token-to-clear'),
    null
  );
});

test('returns null when updating missing user', async () => {
  const missingId = new mongoose.Types.ObjectId();

  const result = await repository.updateUserById(missingId, {
    name: 'Updated Name',
  });

  assert.equal(result, null);
});