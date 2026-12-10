const { test } = require('node:test');
const assert = require('node:assert/strict');

const User = require('../../src/models/user.model');
const repository = require('../../src/repositories/user.repository');

const USER_ID = '507f1f77bcf86cd799439011';

const mockUser = {
  _id: USER_ID,
  name: 'Test User',
  email: 'test@example.com',
};

// ==================== createUser ====================

test('createUser normalizes email and returns sanitized user', async (t) => {
  t.mock.method(User, 'create', async (data) => {
    assert.equal(data.email, 'test@example.com');
    assert.equal(data.passwordHash, 'hashed-password');

    return {
      toJSON: () => mockUser,
    };
  });

  const result = await repository.createUser({
    name: 'Test User',
    email: '  TEST@EXAMPLE.COM  ',
    passwordHash: 'hashed-password',
  });

  assert.deepEqual(result, mockUser);
  assert.equal(result.passwordHash, undefined);
});

test('createUser propagates duplicate email error', async (t) => {
  const error = new Error('Duplicate email');
  error.code = 11000;

  t.mock.method(User, 'create', async () => {
    throw error;
  });

  await assert.rejects(
    () => repository.createUser({ email: 'test@example.com' }),
    (err) => err === error
  );
});

// ==================== findUserById ====================

test('findUserById returns user without requesting secrets', async (t) => {
  const mock = t.mock.method(User, 'findById', async (id) => {
    assert.equal(id, USER_ID);
    return mockUser;
  });

  const result = await repository.findUserById(USER_ID);

  assert.deepEqual(result, mockUser);
  assert.equal(mock.mock.callCount(), 1);
});

test('findUserById includes secrets when requested', async (t) => {
  const userWithSecrets = {
    ...mockUser,
    passwordHash: 'hashed-password',
  };

  let secretsSelected = false;

  const query = {
    select(fields) {
      assert.ok(fields.includes('+passwordHash'));
      secretsSelected = true;
      return this;
    },
    then(resolve, reject) {
      const result = secretsSelected ? userWithSecrets : mockUser;
      return Promise.resolve(result).then(resolve, reject);
    },
  };

  t.mock.method(User, 'findById', (id) => {
    assert.equal(id, USER_ID);
    return query;
  });

  const result = await repository.findUserById(USER_ID, {
    includeSecrets: true,
  });

  assert.equal(secretsSelected, true);
  assert.equal(result.passwordHash, 'hashed-password');
  assert.equal(result._id, USER_ID);
});

test('findUserById returns null for missing user', async (t) => {
  t.mock.method(User, 'findById', async () => null);

  assert.equal(await repository.findUserById(USER_ID), null);
});

// ==================== findUserByEmail ====================

test('findUserByEmail normalizes email before querying', async (t) => {
  t.mock.method(User, 'findOne', async (filter) => {
    assert.deepEqual(filter, {
      email: 'test@example.com',
    });

    return mockUser;
  });

  const result = await repository.findUserByEmail(
    '  TEST@EXAMPLE.COM  '
  );

  assert.deepEqual(result, mockUser);
});

test('findUserByEmail includes secrets when requested', async (t) => {
  const userWithSecrets = {
    ...mockUser,
    passwordHash: 'hashed-password',
  };

  let secretsSelected = false;

  const query = {
    select(fields) {
      assert.ok(fields.includes('+passwordHash'));
      secretsSelected = true;
      return this;
    },
    then(resolve, reject) {
      const result = secretsSelected ? userWithSecrets : mockUser;
      return Promise.resolve(result).then(resolve, reject);
    },
  };

  t.mock.method(User, 'findOne', (filter) => {
    assert.deepEqual(filter, {
      email: 'test@example.com',
    });

    return query;
  });

  const result = await repository.findUserByEmail(
    'test@example.com',
    { includeSecrets: true }
  );

  assert.equal(secretsSelected, true);
  assert.equal(result.passwordHash, 'hashed-password');
  assert.equal(result._id, USER_ID);
});

test('findUserByEmail returns null for missing user', async (t) => {
  t.mock.method(User, 'findOne', async () => null);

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
  test(`${method} queries only unexpired tokens`, async (t) => {
    const before = Date.now();

    t.mock.method(User, 'findOne', (filter) => {
      assert.equal(filter[tokenField], 'token-hash');

      const cutoff = filter[expiryField].$gt;

      assert.ok(cutoff instanceof Date);
      assert.ok(cutoff.getTime() >= before);
      assert.ok(cutoff.getTime() <= Date.now());

      return {
        select(fields) {
          assert.ok(fields.includes(`+${tokenField}`));
          assert.ok(fields.includes(`+${expiryField}`));

          return Promise.resolve(mockUser);
        },
      };
    });

    assert.deepEqual(
      await repository[method]('token-hash'),
      mockUser
    );
  });

  test(`${method} returns null for unmatched token`, async (t) => {
    t.mock.method(User, 'findOne', () => ({
      select: async () => null,
    }));

    assert.equal(await repository[method]('invalid-token'), null);
  });

  test(`${method} rejects empty tokens without querying`, async (t) => {
    const mock = t.mock.method(User, 'findOne', () => {
      assert.fail('Database should not be queried');
    });

    for (const token of [null, undefined, '']) {
      assert.equal(await repository[method](token), null);
    }

    assert.equal(mock.mock.callCount(), 0);
  });
}

// ==================== updateUserById ====================

test('updateUserById normalizes emails and protects user ID', async (t) => {
  const updatedUser = {
    ...mockUser,
    email: 'new@example.com',
  };

  t.mock.method(User, 'findByIdAndUpdate', async (id, update, options) => {
    assert.equal(id, USER_ID);

    assert.deepEqual(update, {
      $set: {
        email: 'new@example.com',
        pendingEmail: 'pending@example.com',
      },
    });

    assert.deepEqual(options, {
      new: true,
      runValidators: true,
    });

    return updatedUser;
  });

  const result = await repository.updateUserById(USER_ID, {
    _id: 'another-id',
    email: '  NEW@EXAMPLE.COM  ',
    pendingEmail: '  PENDING@EXAMPLE.COM  ',
  });

  assert.deepEqual(result, updatedUser);
  assert.equal(result._id, USER_ID);
});

test('updateUserById supports clearing token fields', async (t) => {
  t.mock.method(User, 'findByIdAndUpdate', async (id, update) => {
    assert.deepEqual(update.$set, {
      pendingEmail: null,
      resetPasswordToken: null,
      resetPasswordExpires: null,
    });

    return mockUser;
  });

  await repository.updateUserById(USER_ID, {
    pendingEmail: null,
    resetPasswordToken: null,
    resetPasswordExpires: null,
  });
});

test('updateUserById returns null for missing user', async (t) => {
  t.mock.method(User, 'findByIdAndUpdate', async () => null);

  assert.equal(
    await repository.updateUserById(USER_ID, { name: 'New Name' }),
    null
  );
});

test('updateUserById propagates database errors', async (t) => {
  const error = new Error('Validation failed');

  t.mock.method(User, 'findByIdAndUpdate', async () => {
    throw error;
  });

  await assert.rejects(
    () => repository.updateUserById(USER_ID, { email: 'invalid' }),
    (err) => err === error
  );
});

// ==================== consumeResetToken ====================

test('consumeResetToken atomically updates the password and clears the token', async (t) => {
  const before = Date.now();

  const mock = t.mock.method(
    User,
    'findOneAndUpdate',
    async (filter, update, options) => {
      assert.equal(filter.resetPasswordToken, 'token-hash');

      const cutoff = filter.resetPasswordExpires.$gt;

      assert.ok(cutoff instanceof Date);
      assert.ok(cutoff.getTime() >= before);
      assert.ok(cutoff.getTime() <= Date.now());

      assert.deepEqual(update, {
        $set: {
          passwordHash: 'new-password-hash',
          resetPasswordToken: null,
          resetPasswordExpires: null,
        },
      });

      assert.deepEqual(options, {
        new: true,
        runValidators: true,
      });

      return mockUser;
    }
  );

  const result = await repository.consumeResetToken(
    'token-hash',
    'new-password-hash'
  );

  assert.deepEqual(result, mockUser);
  assert.equal(mock.mock.callCount(), 1);
});

test('consumeResetToken returns null when no valid token matches', async (t) => {
  t.mock.method(User, 'findOneAndUpdate', async () => null);

  const result = await repository.consumeResetToken(
    'invalid-token',
    'new-password-hash'
  );

  assert.equal(result, null);
});

test('consumeResetToken rejects empty tokens without querying', async (t) => {
  const mock = t.mock.method(User, 'findOneAndUpdate', () => {
    assert.fail('Database should not be queried');
  });

  for (const token of [null, undefined, '']) {
    assert.equal(
      await repository.consumeResetToken(
        token,
        'new-password-hash'
      ),
      null
    );
  }

  assert.equal(mock.mock.callCount(), 0);
});

test('consumeResetToken propagates database errors', async (t) => {
  const error = new Error('Database update failed');

  t.mock.method(User, 'findOneAndUpdate', async () => {
    throw error;
  });

  await assert.rejects(
    () => repository.consumeResetToken(
      'token-hash',
      'new-password-hash'
    ),
    (err) => err === error
  );
});

// ==================== consumeEmailVerificationToken ====================

test('consumeEmailVerificationToken atomically updates the email and clears verification fields', async (t) => {
  const before = Date.now();

  const updatedUser = {
    ...mockUser,
    email: 'new@example.com',
    pendingEmail: null,
  };

  const mock = t.mock.method(
    User,
    'findOneAndUpdate',
    async (filter, update, options) => {
      assert.equal(
        filter.emailVerificationToken,
        'token-hash'
      );

      assert.equal(
        filter.pendingEmail,
        'new@example.com'
      );

      const cutoff = filter.emailVerificationExpires.$gt;

      assert.ok(cutoff instanceof Date);
      assert.ok(cutoff.getTime() >= before);
      assert.ok(cutoff.getTime() <= Date.now());

      assert.deepEqual(update, {
        $set: {
          email: 'new@example.com',
          pendingEmail: null,
          emailVerificationToken: null,
          emailVerificationExpires: null,
        },
      });

      assert.deepEqual(options, {
        new: true,
        runValidators: true,
      });

      return updatedUser;
    }
  );

  const result =
    await repository.consumeEmailVerificationToken(
      'token-hash',
      '  NEW@EXAMPLE.COM  '
    );

  assert.deepEqual(result, updatedUser);
  assert.equal(result._id, USER_ID);
  assert.equal(mock.mock.callCount(), 1);
});

test('consumeEmailVerificationToken returns null when no valid token matches', async (t) => {
  t.mock.method(User, 'findOneAndUpdate', async () => null);

  const result =
    await repository.consumeEmailVerificationToken(
      'invalid-token',
      'new@example.com'
    );

  assert.equal(result, null);
});

test('consumeEmailVerificationToken rejects missing arguments without querying', async (t) => {
  const mock = t.mock.method(User, 'findOneAndUpdate', () => {
    assert.fail('Database should not be queried');
  });

  for (const value of [null, undefined, '']) {
    assert.equal(
      await repository.consumeEmailVerificationToken(
        value,
        'new@example.com'
      ),
      null
    );

    assert.equal(
      await repository.consumeEmailVerificationToken(
        'token-hash',
        value
      ),
      null
    );
  }

  assert.equal(mock.mock.callCount(), 0);
});

test('consumeEmailVerificationToken propagates duplicate email errors', async (t) => {
  const error = new Error('Duplicate email');
  error.code = 11000;

  t.mock.method(User, 'findOneAndUpdate', async () => {
    throw error;
  });

  await assert.rejects(
    () => repository.consumeEmailVerificationToken(
      'token-hash',
      'new@example.com'
    ),
    (err) => err === error
  );
});