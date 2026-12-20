const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { createHash } = require('node:crypto');

const env = require('../../../src/config/env');
const userRepository = require('../../../src/repositories/user.repository');
const subscriptionRepository = require('../../../src/repositories/subscription.repository');
const { authService } = require('../../../src/modules/auth/auth.service');
const { userService } = require('../../../src/modules/users/user.service');
const { authMiddleware } = require('../../../src/middlewares/auth.middleware');

const userId = '674f1a2b3c4d5e6f7a8b9c01';
const pendingEmail = 'new@example.com';
const token = 'verification-token';
const tokenHash = createHash('sha256').update(token).digest('hex');

describe('Auth service edge cases (Issue 5.1)', () => {
  it('maps a duplicate key during registration to 409 without linking invitations', async (t) => {
    // Another request registered the email after the initial lookup.
    t.mock.method(userRepository, 'findUserByEmail', async () => null);
    t.mock.method(bcrypt, 'hash', async () => 'mock-password-hash');
    const create = t.mock.method(userRepository, 'createUser', async () => {
      throw Object.assign(new Error('Duplicate key'), { code: 11000 });
    });
    const link = t.mock.method(
      subscriptionRepository, 'linkPendingInvitationsByEmail', async () => {}
    );

    await assert.rejects(
      authService.register({
        name: ' New User ',
        email: ' NEW@EXAMPLE.COM ',
        password: 'Password123!',
      }),
      { statusCode: 409, code: 'EMAIL_ALREADY_EXISTS' }
    );
    assert.equal(create.mock.callCount(), 1);
    assert.deepEqual(create.mock.calls[0].arguments, [{
      name: 'New User',
      email: 'new@example.com',
      passwordHash: 'mock-password-hash',
    }]);
    assert.equal(link.mock.callCount(), 0);
  });

  it('propagates unexpected registration repository errors unchanged', async (t) => {
    const failure = new Error('Database unavailable');
    t.mock.method(userRepository, 'findUserByEmail', async () => null);
    t.mock.method(bcrypt, 'hash', async () => 'mock-password-hash');
    t.mock.method(userRepository, 'createUser', async () => {
      throw failure;
    });
    const link = t.mock.method(
      subscriptionRepository, 'linkPendingInvitationsByEmail', async () => {}
    );

    await assert.rejects(
      authService.register({
        name: 'New User',
        email: 'new@example.com',
        password: 'Password123!',
      }),
      (err) => err === failure
    );
    assert.equal(link.mock.callCount(), 0);
  });

  it('rejects login when the stored user has no password hash', async (t) => {
    t.mock.method(userRepository, 'findUserByEmail', async () => ({
      _id: userId,
      email: 'user@example.com',
    }));
    const compare = t.mock.method(bcrypt, 'compare', async () => true);

    await assert.rejects(
      authService.login({ email: 'user@example.com', password: 'Password123!' }),
      { statusCode: 401, code: 'INVALID_CREDENTIALS' }
    );
    assert.equal(compare.mock.callCount(), 0);
  });
});

describe('User service edge cases (Issue 5.1)', () => {
  it('returns 404 when updating a missing user', async (t) => {
    const update = t.mock.method(userRepository, 'updateUserById', async () => null);

    await assert.rejects(
      userService.updateMe(userId, { emailNotificationsEnabled: false }),
      { statusCode: 404, code: 'RESOURCE_NOT_FOUND' }
    );
    assert.deepEqual(update.mock.calls[0].arguments, [
      userId, { emailNotificationsEnabled: false },
    ]);
  });

  it('returns 404 before changing the password of a missing user', async (t) => {
    t.mock.method(userRepository, 'findUserById', async () => null);
    const update = t.mock.method(userRepository, 'updateUserById', async () => null);

    await assert.rejects(
      userService.changePassword(userId, {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      }),
      { statusCode: 404, code: 'RESOURCE_NOT_FOUND' }
    );
    assert.equal(update.mock.callCount(), 0);
  });

  it('returns 404 before requesting an email change for a missing user', async (t) => {
    t.mock.method(userRepository, 'findUserById', async () => null);
    const update = t.mock.method(userRepository, 'updateUserById', async () => null);

    await assert.rejects(
      userService.requestEmailChange(userId, {
        newEmail: pendingEmail,
        currentPassword: 'Password123!',
      }),
      { statusCode: 404, code: 'RESOURCE_NOT_FOUND' }
    );
    assert.equal(update.mock.callCount(), 0);
  });

  it('rejects changing to the same email after normalization', async (t) => {
    t.mock.method(userRepository, 'findUserById', async () => ({
      _id: userId,
      email: 'user@example.com',
      passwordHash: 'mock-password-hash',
    }));
    t.mock.method(bcrypt, 'compare', async () => true);
    const lookup = t.mock.method(userRepository, 'findUserByEmail', async () => null);
    const update = t.mock.method(userRepository, 'updateUserById', async () => null);

    await assert.rejects(
      userService.requestEmailChange(userId, {
        newEmail: ' USER@EXAMPLE.COM ',
        currentPassword: 'Password123!',
      }),
      { statusCode: 400, code: 'VALIDATION_ERROR' }
    );
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(update.mock.callCount(), 0);
  });

  it('rejects a verification token if the pending email is absent', async (t) => {
    t.mock.method(userRepository, 'findUserByEmailVerificationHash', async () => ({
      _id: userId,
      pendingEmail: null,
    }));
    const consume = t.mock.method(
      userRepository, 'consumeEmailVerificationToken', async () => null
    );

    await assert.rejects(
      userService.verifyEmailChange({ token }),
      { statusCode: 400, code: 'INVALID_OR_EXPIRED_TOKEN' }
    );
    assert.equal(consume.mock.callCount(), 0);
  });

  it('rejects verification when another user now owns the pending email', async (t) => {
    t.mock.method(userRepository, 'findUserByEmailVerificationHash', async () => ({
      _id: userId,
      pendingEmail,
    }));
    t.mock.method(userRepository, 'findUserByEmail', async () => ({
      _id: '674f1a2b3c4d5e6f7a8b9c02',
      email: pendingEmail,
    }));
    const consume = t.mock.method(
      userRepository, 'consumeEmailVerificationToken', async () => null
    );

    await assert.rejects(
      userService.verifyEmailChange({ token }),
      { statusCode: 409, code: 'EMAIL_ALREADY_EXISTS' }
    );
    assert.equal(consume.mock.callCount(), 0);
  });

  it('maps a duplicate key during atomic email verification to 409', async (t) => {
    t.mock.method(userRepository, 'findUserByEmailVerificationHash', async () => ({
      _id: userId,
      pendingEmail,
    }));
    t.mock.method(userRepository, 'findUserByEmail', async () => null);
    const consume = t.mock.method(
      userRepository, 'consumeEmailVerificationToken', async () => {
        throw Object.assign(new Error('Duplicate key'), { code: 11000 });
      }
    );

    await assert.rejects(
      userService.verifyEmailChange({ token }),
      { statusCode: 409, code: 'EMAIL_ALREADY_EXISTS' }
    );
    assert.equal(consume.mock.callCount(), 1);
    assert.deepEqual(consume.mock.calls[0].arguments, [tokenHash, pendingEmail]);
  });

  it('propagates unexpected email verification repository errors unchanged', async (t) => {
    const failure = new Error('Database unavailable');
    t.mock.method(userRepository, 'findUserByEmailVerificationHash', async () => ({
      _id: userId,
      pendingEmail,
    }));
    t.mock.method(userRepository, 'findUserByEmail', async () => null);
    t.mock.method(userRepository, 'consumeEmailVerificationToken', async () => {
      throw failure;
    });

    await assert.rejects(
      userService.verifyEmailChange({ token }),
      (err) => err === failure
    );
  });
});

describe('Auth middleware edge cases (Issue 5.1)', () => {
  it('rejects an empty Bearer token', () => {
    const req = { headers: { authorization: 'Bearer   ' } };
    let calls = 0;
    authMiddleware(req, {}, (error) => {
      calls += 1;
      assert.equal(error.statusCode, 401);
      assert.equal(error.code, 'UNAUTHORIZED');
    });
    assert.equal(calls, 1);
    assert.equal(req.user, undefined);
  });

  it('rejects a correctly signed JWT without a user identifier', () => {
    const invalidToken = jwt.sign({ purpose: 'test' }, env.jwtSecret, {
      expiresIn: '5m',
    });
    const req = { headers: { authorization: `Bearer ${invalidToken}` } };
    let calls = 0;
    authMiddleware(req, {}, (error) => {
      calls += 1;
      assert.equal(error.statusCode, 401);
      assert.equal(error.code, 'UNAUTHORIZED');
    });
    assert.equal(calls, 1);
    assert.equal(req.user, undefined);
  });
});
