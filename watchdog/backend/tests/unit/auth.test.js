const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const express = require('express');

// Mock repositories and email service for isolated testing.
const usersStore = new Map();
let idCounter = 1;
let linkedInvitationsCalls = [];
let shouldFailInvitationLink = false;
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

const mockUserRepository = {
  async createUser({
    name,
    email,
    passwordHash,
    emailNotificationsEnabled = true,
  }) {
    const normalized = email.toLowerCase().trim();

    for (const existing of usersStore.values()) {
      if (existing.email === normalized) {
        const dupErr = new Error('Duplicate email');
        dupErr.code = 11000;
        throw dupErr;
      }
    }

    const now = new Date().toISOString();

    const user = {
      _id: `674f1a2b3c4d5e6f7a8b9c0${idCounter++}`,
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

  async findUserByResetTokenHash(tokenHash) {
    const now = new Date();

    for (const user of usersStore.values()) {
      if (
        user.resetPasswordToken === tokenHash &&
        user.resetPasswordExpires &&
        new Date(user.resetPasswordExpires) > now
      ) {
        return { ...user };
      }
    }

    return null;
  },

  // Simulate atomic reset token consumption.
  async consumeResetToken(tokenHash, passwordHash) {
    if (!tokenHash) {
      return null;
    }

    const now = new Date();

    for (const user of usersStore.values()) {
      if (
        user.resetPasswordToken === tokenHash &&
        user.resetPasswordExpires &&
        new Date(user.resetPasswordExpires) > now
      ) {
        Object.assign(user, {
          passwordHash,
          resetPasswordToken: null,
          resetPasswordExpires: null,
          updatedAt: new Date().toISOString(),
        });

        return stripSecrets(user);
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
};

const mockSubscriptionRepository = {
  async linkPendingInvitationsByEmail(email, userId) {
    if (shouldFailInvitationLink) {
      throw new Error('Temporary DB error while linking invitations');
    }

    linkedInvitationsCalls.push({ email, userId });

    return 1;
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

const authRoutes = require('../../src/modules/auth/auth.routes');
const { errorMiddleware } = require('../../src/middlewares/error.middleware');

describe('Auth Endpoints (/api/v1/auth)', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = express();

    app.use(express.json());
    app.use('/api/v1/auth', authRoutes);
    app.use(errorMiddleware);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();

        baseUrl = `http://127.0.0.1:${port}/api/v1/auth`;

        resolve();
      });
    });
  });

  after(async () => {
    Module._load = originalLoad;

    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    usersStore.clear();
    idCounter = 1;
    linkedInvitationsCalls = [];
    shouldFailInvitationLink = false;
    sentEmails = [];
  });

  describe('POST /register', () => {
    it('registers a user, hashes the password, links pending invitations and returns 201 without secrets', async () => {
      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '  Ayala Biton  ',
          email: '  Ayala@Example.COM ',
          password: 'Password123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.ok(body.data.token);
      assert.equal(body.data.user.name, 'Ayala Biton');
      assert.equal(body.data.user.email, 'ayala@example.com');

      // Verify that sensitive fields are not exposed.
      assert.equal(body.data.user.passwordHash, undefined);
      assert.equal(body.data.user.resetPasswordToken, undefined);
      assert.equal(body.data.user.emailVerificationToken, undefined);

      // Verify that the stored password is hashed.
      const storedUser = usersStore.get(body.data.user._id);

      assert.notEqual(storedUser.passwordHash, 'Password123!');
      assert.equal(
        await bcrypt.compare('Password123!', storedUser.passwordHash),
        true
      );

      // Verify that pending invitations are linked.
      assert.equal(linkedInvitationsCalls.length, 1);

      assert.deepEqual(linkedInvitationsCalls[0], {
        email: 'ayala@example.com',
        userId: body.data.user._id,
      });
    });

    it('returns 201 even when linking pending invitations temporarily fails', async () => {
      shouldFailInvitationLink = true;

      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Dana Cohen',
          email: 'dana@example.com',
          password: 'Password123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.ok(body.data.token);
    });

    it('returns 409 EMAIL_ALREADY_EXISTS for a registered email address', async () => {
      await mockUserRepository.createUser({
        name: 'Ayala',
        email: 'ayala@example.com',
        passwordHash: 'hashed',
      });

      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Another Ayala',
          email: 'AYALA@example.com',
          password: 'Password123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 409);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'EMAIL_ALREADY_EXISTS');
    });

    it('returns 400 VALIDATION_ERROR for invalid registration data', async () => {
      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'A',
          email: 'not-an-email',
          password: '123',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 400);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
      assert.ok(Array.isArray(body.error.details));
      assert.equal(body.error.details.length >= 3, true);
    });
  });

  describe('POST /login', () => {
    beforeEach(async () => {
      const passwordHash = await bcrypt.hash('CorrectPass123!', 10);

      await mockUserRepository.createUser({
        name: 'Ayala Biton',
        email: 'ayala@example.com',
        passwordHash,
      });
    });

    it('returns 200 with a JWT and sanitized user data for valid credentials', async () => {
      const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'AYALA@example.com',
          password: 'CorrectPass123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.ok(body.data.token);
      assert.equal(body.data.user.email, 'ayala@example.com');
      assert.equal(body.data.user.passwordHash, undefined);
    });

    it('returns 401 INVALID_CREDENTIALS for an incorrect password', async () => {
      const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayala@example.com',
          password: 'WrongPassword!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('returns the same 401 INVALID_CREDENTIALS for an unknown email', async () => {
      const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'unknown@example.com',
          password: 'CorrectPass123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });
  });

  describe('POST /forgot-password & POST /reset-password', () => {
    let createdUserId;

    beforeEach(async () => {
      const passwordHash = await bcrypt.hash('OldPassword123!', 10);

      const user = await mockUserRepository.createUser({
        name: 'Ayala Biton',
        email: 'ayala@example.com',
        passwordHash,
      });

      createdUserId = user._id;
    });

    it('returns the same 200 response for existing and unknown emails and stores a hashed token', async () => {
      const resExisting = await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayala@example.com',
        }),
      });

      const bodyExisting = await resExisting.json();

      const resNonExisting = await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'doesnotexist@example.com',
        }),
      });

      const bodyNonExisting = await resNonExisting.json();

      assert.equal(resExisting.status, 200);
      assert.equal(resNonExisting.status, 200);
      assert.equal(bodyExisting.message, bodyNonExisting.message);

      // Only the registered user should receive an email.
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].to, 'ayala@example.com');

      const tokenMatch = sentEmails[0].text.match(/token=([a-f0-9]+)/);

      assert.ok(tokenMatch, 'The password reset link must contain a token');

      const rawToken = tokenMatch[1];

      // Verify that only the SHA-256 hash is stored.
      const storedUser = usersStore.get(createdUserId);

      const expectedHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      assert.equal(storedUser.resetPasswordToken, expectedHash);
      assert.notEqual(storedUser.resetPasswordToken, rawToken);
    });

    it('resets the password with a valid token and prevents token reuse', async () => {
      await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayala@example.com',
        }),
      });

      const rawToken = sentEmails[0].text.match(/token=([a-f0-9]+)/)[1];

      // Reset the password using a valid token.
      const resetRes = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawToken,
          newPassword: 'BrandNewPassword123!',
        }),
      });

      const resetBody = await resetRes.json();

      assert.equal(resetRes.status, 200);
      assert.equal(resetBody.success, true);

      // Verify that the token is cleared and the new password is valid.
      const storedUser = usersStore.get(createdUserId);

      assert.equal(storedUser.resetPasswordToken, null);
      assert.equal(storedUser.resetPasswordExpires, null);

      assert.equal(
        await bcrypt.compare(
          'BrandNewPassword123!',
          storedUser.passwordHash
        ),
        true
      );

      // Reusing the same token must fail.
      const reuseRes = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawToken,
          newPassword: 'AnotherPassword123!',
        }),
      });

      const reuseBody = await reuseRes.json();

      assert.equal(reuseRes.status, 400);
      assert.equal(reuseBody.error.code, 'INVALID_OR_EXPIRED_TOKEN');
    });

    it('returns 400 INVALID_OR_EXPIRED_TOKEN for an invalid token', async () => {
      const res = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'invalid_token_value',
          newPassword: 'BrandNewPassword123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
    });

    it('returns 400 INVALID_OR_EXPIRED_TOKEN for an expired token', async () => {
      const rawToken = crypto.randomBytes(32).toString('hex');

      const tokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      await mockUserRepository.updateUserById(createdUserId, {
        resetPasswordToken: tokenHash,
        resetPasswordExpires: new Date(Date.now() - 60000),
      });

      const res = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawToken,
          newPassword: 'BrandNewPassword123!',
        }),
      });

      const body = await res.json();

      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
    });

    it('prevents concurrent requests from consuming the same reset token', async () => {
      await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayala@example.com',
        }),
      });

      const rawToken = sentEmails[0].text.match(/token=([a-f0-9]+)/)[1];

      const resetPassword = (newPassword) =>
        fetch(`${baseUrl}/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            token: rawToken,
            newPassword,
          }),
        });

      const passwords = [
        'ConcurrentPassword1!',
        'ConcurrentPassword2!',
      ];

      const responses = await Promise.all(
        passwords.map(resetPassword)
      );

      const statuses = responses
        .map((response) => response.status)
        .sort();

      assert.deepEqual(statuses, [200, 400]);

      const rejected = responses.find(
        (response) => response.status === 400
      );

      const rejectedBody = await rejected.json();

      assert.equal(
        rejectedBody.error.code,
        'INVALID_OR_EXPIRED_TOKEN'
      );

      // Verify that only the successful request changed the password.
      const successfulIndex = responses.findIndex(
        (response) => response.status === 200
      );

      const storedUser = usersStore.get(createdUserId);

      assert.equal(
        await bcrypt.compare(
          passwords[successfulIndex],
          storedUser.passwordHash
        ),
        true
      );

      assert.equal(storedUser.resetPasswordToken, null);
      assert.equal(storedUser.resetPasswordExpires, null);
    });
  });
});