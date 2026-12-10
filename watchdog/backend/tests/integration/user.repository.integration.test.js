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

// ==================== consumeResetToken ====================

test('consumeResetToken updates the password and clears the token', async () => {
  const token = randomUUID();

  const user = await createTestUser({
    resetPasswordToken: token,
    resetPasswordExpires: new Date(Date.now() + 60000),
  });

  const result = await repository.consumeResetToken(
    token,
    'new-password-hash'
  );

  assert.ok(result);
  assert.equal(result._id.toString(), user._id.toString());
  assertNoSecrets(result);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.passwordHash, 'new-password-hash');
  assert.equal(stored.resetPasswordToken, null);
  assert.equal(stored.resetPasswordExpires, null);

  assert.equal(
    await repository.consumeResetToken(token, 'another-hash'),
    null
  );
});

test('consumeResetToken rejects an expired token without changing the password', async () => {
  const token = randomUUID();

  const user = await createTestUser({
    resetPasswordToken: token,
    resetPasswordExpires: new Date(Date.now() - 60000),
  });

  const result = await repository.consumeResetToken(
    token,
    'new-password-hash'
  );

  assert.equal(result, null);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.passwordHash, 'test-password-hash');
  assert.equal(stored.resetPasswordToken, token);
});

test('consumeResetToken allows only one concurrent update', async () => {
  const token = randomUUID();

  const user = await createTestUser({
    resetPasswordToken: token,
    resetPasswordExpires: new Date(Date.now() + 60000),
  });

  const passwordHashes = [
    'first-password-hash',
    'second-password-hash',
  ];

  const results = await Promise.all(
    passwordHashes.map((passwordHash) =>
      repository.consumeResetToken(token, passwordHash)
    )
  );

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.filter((result) => result === null).length, 1);

  const winnerIndex = results.findIndex(Boolean);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(
    stored.passwordHash,
    passwordHashes[winnerIndex]
  );

  assert.equal(stored.resetPasswordToken, null);
  assert.equal(stored.resetPasswordExpires, null);
});

// ==================== consumeEmailVerificationToken ====================

test('consumeEmailVerificationToken updates the email and preserves the user ID', async () => {
  const token = randomUUID();
  const newEmail = `${randomUUID()}@example.com`;

  const user = await createTestUser({
    pendingEmail: newEmail,
    emailVerificationToken: token,
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  const result =
    await repository.consumeEmailVerificationToken(
      token,
      `  ${newEmail.toUpperCase()}  `
    );

  assert.ok(result);
  assert.equal(result._id.toString(), user._id.toString());
  assert.equal(result.email, newEmail);
  assert.equal(result.pendingEmail, null);
  assertNoSecrets(result);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.email, newEmail);
  assert.equal(stored.pendingEmail, null);
  assert.equal(stored.emailVerificationToken, null);
  assert.equal(stored.emailVerificationExpires, null);

  assert.equal(
    await repository.consumeEmailVerificationToken(
      token,
      newEmail
    ),
    null
  );
});

test('consumeEmailVerificationToken rejects an expired token', async () => {
  const token = randomUUID();
  const newEmail = `${randomUUID()}@example.com`;

  const user = await createTestUser({
    pendingEmail: newEmail,
    emailVerificationToken: token,
    emailVerificationExpires: new Date(Date.now() - 60000),
  });

  const result =
    await repository.consumeEmailVerificationToken(
      token,
      newEmail
    );

  assert.equal(result, null);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.email, user.email);
  assert.equal(stored.pendingEmail, newEmail);
  assert.equal(stored.emailVerificationToken, token);
});

test('consumeEmailVerificationToken allows only one concurrent update', async () => {
  const token = randomUUID();
  const newEmail = `${randomUUID()}@example.com`;

  const user = await createTestUser({
    pendingEmail: newEmail,
    emailVerificationToken: token,
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  const results = await Promise.all([
    repository.consumeEmailVerificationToken(token, newEmail),
    repository.consumeEmailVerificationToken(token, newEmail),
  ]);

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.filter((result) => result === null).length, 1);

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.email, newEmail);
  assert.equal(stored.pendingEmail, null);
  assert.equal(stored.emailVerificationToken, null);
  assert.equal(stored.emailVerificationExpires, null);
});

test('consumeEmailVerificationToken rejects a replaced token or mismatched pending email', async () => {
  const oldToken = randomUUID();
  const newToken = randomUUID();

  const firstEmail = `${randomUUID()}@example.com`;
  const secondEmail = `${randomUUID()}@example.com`;

  const user = await createTestUser({
    pendingEmail: firstEmail,
    emailVerificationToken: oldToken,
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  await repository.updateUserById(user._id, {
    pendingEmail: secondEmail,
    emailVerificationToken: newToken,
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  assert.equal(
    await repository.consumeEmailVerificationToken(
      oldToken,
      firstEmail
    ),
    null
  );

  assert.equal(
    await repository.consumeEmailVerificationToken(
      newToken,
      firstEmail
    ),
    null
  );

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.email, user.email);
  assert.equal(stored.pendingEmail, secondEmail);
  assert.equal(stored.emailVerificationToken, newToken);

  const result =
    await repository.consumeEmailVerificationToken(
      newToken,
      secondEmail
    );

  assert.ok(result);
  assert.equal(result.email, secondEmail);
});

test('consumeEmailVerificationToken rejects duplicate emails without consuming the token', async () => {
  const existingUser = await createTestUser();
  const token = randomUUID();

  const user = await createTestUser({
    pendingEmail: existingUser.email,
    emailVerificationToken: token,
    emailVerificationExpires: new Date(Date.now() + 60000),
  });

  await assert.rejects(
    () => repository.consumeEmailVerificationToken(
      token,
      existingUser.email
    ),
    (error) => error.code === 11000
  );

  const stored = await repository.findUserById(user._id, {
    includeSecrets: true,
  });

  assert.equal(stored.email, user.email);
  assert.equal(stored.pendingEmail, existingUser.email);
  assert.equal(stored.emailVerificationToken, token);
  assert.ok(stored.emailVerificationExpires > new Date());
});