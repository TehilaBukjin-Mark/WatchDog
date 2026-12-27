const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const env = require('../../src/config/env');

// Mock repositories and email service
const usersStore = new Map();
let idCounter = 1;
let sentEmails = [];

const stripSecrets = (user) => {
  if (!user) return null;

  const {
    passwordHash,
    resetPasswordToken,
    resetPasswordExpires,
    emailVerificationToken,
    emailVerificationExpires,
    ...safeUser
  } = user;

  return { ...safeUser };
};

const hashToken = (token) =>
  crypto.createHash('sha256').update(token).digest('hex');

const mockUserRepository = {
  async createUser({
    name,
    email,
    passwordHash,
    emailNotificationsEnabled = true,
  }) {
    const normalized = email.toLowerCase().trim();
    const now = new Date().toISOString();

    const user = {
      _id: `674f1a2b3c4d5e6f7a8b9d0${idCounter++}`,
      name,
      email: normalized,
      passwordHash,
      emailNotificationsEnabled,
      pendingEmail: null,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      emailVerificationToken: null,
      emailVerificationExpires: null,
      createdAt: now,
      updatedAt: now,
    };

    usersStore.set(user._id, user);

    return stripSecrets(user);
  },

  async findUserByEmail(email, { includeSecrets = false } = {}) {
    const normalized = email.toLowerCase().trim();

    for (const user of usersStore.values()) {
      if (user.email === normalized) {
        return includeSecrets ? { ...user } : stripSecrets(user);
      }
    }

    return null;
  },

  async findUserById(userId, { includeSecrets = false } = {}) {
    const user = usersStore.get(String(userId));

    if (!user) return null;

    return includeSecrets ? { ...user } : stripSecrets(user);
  },

  async findUserByEmailVerificationHash(tokenHash) {
    const now = new Date();

    for (const user of usersStore.values()) {
      if (
        user.emailVerificationToken === tokenHash &&
        user.emailVerificationExpires &&
        new Date(user.emailVerificationExpires) > now
      ) {
        return { ...user };
      }
    }

    return null;
  },

  async updateUserById(userId, updateFields) {
    const user = usersStore.get(String(userId));

    if (!user) return null;

    Object.assign(user, updateFields, {
      updatedAt: new Date().toISOString(),
    });

    return stripSecrets(user);
  },

  async consumeEmailVerificationToken(tokenHash, pendingEmail) {
    if (!tokenHash || !pendingEmail) return null;

    const normalizedEmail = pendingEmail.toLowerCase().trim();
    const now = new Date();

    for (const user of usersStore.values()) {
      if (
        user.emailVerificationToken === tokenHash &&
        user.emailVerificationExpires &&
        new Date(user.emailVerificationExpires) > now &&
        user.pendingEmail === normalizedEmail
      ) {
        // Simulate the unique email index.
        for (const existingUser of usersStore.values()) {
          if (
            existingUser._id !== user._id &&
            existingUser.email === normalizedEmail
          ) {
            const error = new Error('Duplicate email address');
            error.code = 11000;
            throw error;
          }
        }

        // Simulate atomic token consumption.
        Object.assign(user, {
          email: normalizedEmail,
          pendingEmail: null,
          emailVerificationToken: null,
          emailVerificationExpires: null,
          updatedAt: new Date().toISOString(),
        });

        return stripSecrets(user);
      }
    }

    return null;
  },
};

const mockSubscriptionRepository = {
  async linkPendingInvitationsByEmail() {
    return 0;
  },
};

const mockEmailService = {
  async sendEmail(payload) {
    sentEmails.push(payload);
  },
};

// Replace external dependencies with mocks.
const originalLoad = Module._load;

Module._load = function patchedLoad(request, parent, isMain) {
  if (request.includes('repositories/user.repository')) {
    return mockUserRepository;
  }

  if (request.includes('repositories/subscription.repository')) {
    return mockSubscriptionRepository;
  }

  if (request.includes('services-shared/email.service')) {
    return mockEmailService;
  }

  return originalLoad.apply(this, arguments);
};

const userRoutes = require('../../src/modules/users/user.routes');
const {
  errorMiddleware,
} = require('../../src/middlewares/error.middleware');

const signToken = (userId) =>
  jwt.sign({ userId }, env.jwtSecret, { expiresIn: '1h' });

describe('Users Profile Endpoints (/api/v1/users)', () => {
  let server;
  let baseUrl;
  let testUser;
  let authToken;

  before(async () => {
    const app = express();

    app.use(express.json());
    app.use('/api/v1/users', userRoutes);
    app.use(errorMiddleware);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();

        baseUrl = `http://127.0.0.1:${port}/api/v1/users`;

        resolve();
      });
    });
  });

  after(async () => {
    Module._load = originalLoad;

    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    usersStore.clear();
    idCounter = 1;
    sentEmails = [];

    const passwordHash = await bcrypt.hash('CurrentPass123!', 10);

    testUser = await mockUserRepository.createUser({
      name: 'Ayala Biton',
      email: 'ayala@example.com',
      passwordHash,
      emailNotificationsEnabled: true,
    });

    authToken = signToken(testUser._id);
  });

  const verifyEmailToken = async (token) => {
    const response = await fetch(`${baseUrl}/verify-email-change`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ token }),
    });

    return {
      status: response.status,
      body: await response.json(),
    };
  };

  const prepareVerificationToken = ({
    expired = false,
  } = {}) => {
    const token = crypto.randomBytes(32).toString('hex');
    const storedUser = usersStore.get(testUser._id);

    Object.assign(storedUser, {
      pendingEmail: 'new.ayala@example.com',
      emailVerificationToken: hashToken(token),
      emailVerificationExpires: new Date(
        Date.now() + (expired ? -60000 : 600000)
      ),
    });

    return token;
  };

  describe('GET /me', () => {
    it('returns 200 with the authenticated user profile without sensitive fields', async () => {
      const res = await fetch(`${baseUrl}/me`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });

      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data._id, testUser._id);
      assert.equal(body.data.email, 'ayala@example.com');

      for (const field of [
        'passwordHash',
        'resetPasswordToken',
        'resetPasswordExpires',
        'emailVerificationToken',
        'emailVerificationExpires',
      ]) {
        assert.equal(body.data[field], undefined);
      }
    });

    it('returns 401 UNAUTHORIZED when the authentication token is missing', async () => {
      const res = await fetch(`${baseUrl}/me`);
      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'UNAUTHORIZED');
    });

    it('returns 404 RESOURCE_NOT_FOUND when the user no longer exists', async () => {
      usersStore.delete(testUser._id);

      const res = await fetch(`${baseUrl}/me`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });

      const body = await res.json();

      assert.equal(res.status, 404);
      assert.equal(body.error.code, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('PATCH /me', () => {

    for (const [avatarId, status] of [
      ['original', 200],
      ['blue', 200],
      ['scarf', 200],
      ['corgi', 200],
      ['shepherd', 200],
      ['poodle', 200],
      ['unknown-avatar', 400],
      [123, 400],
    ]) {
      it(`validates avatar selection: ${avatarId}`, async () => {
        const res = await fetch(`${baseUrl}/me`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ avatarId }),
        });

        const body = await res.json();
        assert.equal(res.status, status);

        if (status === 200) {
          assert.equal(body.data.avatarId, avatarId);
          const stored = [...usersStore.values()].find(
            (user) => String(user._id) === String(body.data._id)
          );
          assert.equal(stored.avatarId, avatarId);
        } else {
          assert.equal(body.error.code, 'VALIDATION_ERROR');
        }
      });
    }

    it('updates the name and email notification preference successfully', async () => {
      const res = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: '  Ayala Levi  ',
          emailNotificationsEnabled: false,
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.name, 'Ayala Levi');
      assert.equal(body.data.emailNotificationsEnabled, false);
    });

    it('returns 400 VALIDATION_ERROR for an empty body or a non-boolean value', async () => {
      const emptyRes = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });

      const emptyBody = await emptyRes.json();

      assert.equal(emptyRes.status, 400);
      assert.equal(emptyBody.error.code, 'VALIDATION_ERROR');

      const badBoolRes = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          emailNotificationsEnabled: 'false',
        }),
      });

      const badBoolBody = await badBoolRes.json();

      assert.equal(badBoolRes.status, 400);
      assert.equal(badBoolBody.error.code, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /me/password', () => {
    it('changes the password when the current password is valid', async () => {
      const res = await fetch(`${baseUrl}/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'CurrentPass123!',
          newPassword: 'UpdatedNewPass456!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);

      const storedUser = usersStore.get(testUser._id);

      assert.equal(
        await bcrypt.compare(
          'UpdatedNewPass456!',
          storedUser.passwordHash
        ),
        true
      );
    });

    it('returns 401 INVALID_CREDENTIALS when the current password is incorrect', async () => {
      const res = await fetch(`${baseUrl}/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'WrongCurrentPassword!',
          newPassword: 'UpdatedNewPass456!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('returns 400 VALIDATION_ERROR when the new password equals the current password', async () => {
      const res = await fetch(`${baseUrl}/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'CurrentPass123!',
          newPassword: 'CurrentPass123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    });
  });

  describe('POST /me/email-change & POST /verify-email-change', () => {
    it('completes the full two-step email change process', async () => {
      // Step 1: Request an email change.
      const reqRes = await fetch(`${baseUrl}/me/email-change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          newEmail: '  New.Ayala@Example.COM ',
          currentPassword: 'CurrentPass123!',
        }),
      });

      const reqBody = await reqRes.json();

      assert.equal(reqRes.status, 200);
      assert.equal(reqBody.success, true);

      assert.equal(
        reqBody.data.pendingEmail,
        'new.ayala@example.com'
      );

      // The current email must remain unchanged before verification.
      const midUser = usersStore.get(testUser._id);

      assert.equal(midUser.email, 'ayala@example.com');
      assert.equal(midUser.pendingEmail, 'new.ayala@example.com');

      // Extract the raw token from the verification email.
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].to, 'new.ayala@example.com');

      const match = sentEmails[0].text.match(/token=([a-f0-9]+)/);

      assert.ok(match, 'The verification email must contain a token');

      const rawToken = match[1];

      assert.equal(
        midUser.emailVerificationToken,
        hashToken(rawToken)
      );

      assert.notEqual(
        midUser.emailVerificationToken,
        rawToken
      );

      assert.ok(
        new Date(midUser.emailVerificationExpires) > new Date()
      );

      // Step 2: Verify the token and update the email.
      const result = await verifyEmailToken(rawToken);

      assert.equal(result.status, 200);
      assert.equal(result.body.success, true);
      assert.equal(result.body.data.email, 'new.ayala@example.com');

      // Verify that temporary verification fields are cleared.
      const finalUser = usersStore.get(testUser._id);

      assert.equal(finalUser._id, testUser._id);
      assert.equal(finalUser.email, 'new.ayala@example.com');
      assert.equal(finalUser.pendingEmail, null);
      assert.equal(finalUser.emailVerificationToken, null);
      assert.equal(finalUser.emailVerificationExpires, null);
    });

    it('returns 401 INVALID_CREDENTIALS when the current password is incorrect', async () => {
      const res = await fetch(`${baseUrl}/me/email-change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          newEmail: 'new.ayala@example.com',
          currentPassword: 'WrongPassword!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('returns 409 EMAIL_ALREADY_EXISTS when the new email belongs to another user', async () => {
      await mockUserRepository.createUser({
        name: 'Existing User',
        email: 'taken@example.com',
        passwordHash: 'hashed',
      });

      const res = await fetch(`${baseUrl}/me/email-change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          newEmail: 'taken@example.com',
          currentPassword: 'CurrentPass123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 409);
      assert.equal(body.error.code, 'EMAIL_ALREADY_EXISTS');
    });

    it('returns 400 INVALID_OR_EXPIRED_TOKEN for an invalid verification token', async () => {
      const result = await verifyEmailToken(
        'bad_verification_token'
      );

      assert.equal(result.status, 400);

      assert.equal(
        result.body.error.code,
        'INVALID_OR_EXPIRED_TOKEN'
      );
    });

    it('rejects an expired email verification token', async () => {
      const token = prepareVerificationToken({
        expired: true,
      });

      const result = await verifyEmailToken(token);

      assert.equal(result.status, 400);

      assert.equal(
        result.body.error.code,
        'INVALID_OR_EXPIRED_TOKEN'
      );

      const storedUser = usersStore.get(testUser._id);

      assert.equal(storedUser.email, 'ayala@example.com');
    });

    it('allows an email verification token to be consumed only once', async () => {
      const token = prepareVerificationToken();

      const first = await verifyEmailToken(token);
      const second = await verifyEmailToken(token);

      assert.equal(first.status, 200);
      assert.equal(second.status, 400);

      assert.equal(
        second.body.error.code,
        'INVALID_OR_EXPIRED_TOKEN'
      );

      const storedUser = usersStore.get(testUser._id);

      assert.equal(storedUser.email, 'new.ayala@example.com');
      assert.equal(storedUser.pendingEmail, null);
      assert.equal(storedUser.emailVerificationToken, null);
      assert.equal(storedUser.emailVerificationExpires, null);
    });

    it('prevents concurrent requests from consuming the same email verification token', async () => {
      const token = prepareVerificationToken();

      const results = await Promise.all([
        verifyEmailToken(token),
        verifyEmailToken(token),
      ]);

      const statuses = results
        .map((result) => result.status)
        .sort();

      assert.deepEqual(statuses, [200, 400]);

      const rejected = results.find(
        (result) => result.status === 400
      );

      assert.equal(
        rejected.body.error.code,
        'INVALID_OR_EXPIRED_TOKEN'
      );

      const storedUser = usersStore.get(testUser._id);

      assert.equal(storedUser._id, testUser._id);
      assert.equal(storedUser.email, 'new.ayala@example.com');
      assert.equal(storedUser.pendingEmail, null);
      assert.equal(storedUser.emailVerificationToken, null);
      assert.equal(storedUser.emailVerificationExpires, null);
    });
  });
});