const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');

const env = require('../../../src/config/env');
const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const emailService = require('../../../src/services-shared/email.service');
const app = require('../../../src/app');

describe('Google Authentication Integration', () => {
  const dbName = `watchdog_test_google_${randomUUID().replaceAll('-', '')}`;
  const originalClientId = env.googleClientId;
  const originalSendEmail = emailService.sendEmail;
  const sentEmails = [];

  let server;
  let baseUrl;

  const identity = (id, overrides = {}) => ({
    sub: `google-${id}`,
    email: `${id}@gmail.com`,
    email_verified: true,
    name: 'Google Test User',
    ...overrides,
  });

  const mockGoogle = (t, payload) =>
    t.mock.method(
      OAuth2Client.prototype,
      'verifyIdToken',
      async () => ({
        getPayload: () => payload,
      })
    );

  const request = async (method, path, data, token, language) => {
    const headers = { 'Content-Type': 'application/json' };
    if (language) headers['Accept-Language'] = language;

    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${baseUrl}/api/v1${path}`, {
      method,
      headers,
      ...(data !== undefined && {
        body: JSON.stringify(data),
      }),
    });

    return {
      status: response.status,
      body: await response.json(),
    };
  };

  const googleLogin = (language) =>
    request('POST', '/auth/google', {
      credential: 'mock-google-token',
    }, undefined, language);

  const assertNoSecrets = (user) => {
    for (const field of [
      'googleId',
      'passwordHash',
      'resetPasswordToken',
      'resetPasswordExpires',
      'emailVerificationToken',
      'emailVerificationExpires',
    ]) {
      assert.equal(user[field], undefined);
    }
  };

  const createGoogleAccount = async (t, id) => {
    const payload = identity(id);
    mockGoogle(t, payload);

    const result = await googleLogin();

    assert.equal(result.status, 200, JSON.stringify(result.body));

    return {
      ...result.body.data,
      payload,
    };
  };

  before(async () => {
    const uri = process.env.WATCHDOG_TEST_MONGO_URI;

    assert.ok(uri, 'WATCHDOG_TEST_MONGO_URI is required');
    assert.match(
      uri,
      /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/
    );

    assert.equal(mongoose.connection.readyState, 0);

    await mongoose.connect(uri, { dbName });
    assert.equal(mongoose.connection.name, dbName);

    await User.init();
    await Subscription.init();

    env.googleClientId = 'watchdog-test.apps.googleusercontent.com';

    emailService.sendEmail = async (payload) => {
      sentEmails.push(payload);
    };

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  after(async () => {
    env.googleClientId = originalClientId;
    emailService.sendEmail = originalSendEmail;

    try {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }

      if (
        mongoose.connection.readyState === 1 &&
        mongoose.connection.name === dbName
      ) {
        await mongoose.connection.dropDatabase();
      }
    } finally {
      await mongoose.disconnect();
    }
  });

  it('creates a Google account without a password and returns a valid JWT', async (t) => {
    const { user, token, payload } =
      await createGoogleAccount(t, 'registration');

    assert.equal(user.email, payload.email);
    assert.equal(user.authProvider, 'google');
    assertNoSecrets(user);

    const stored = await User.findById(user._id)
      .select('+passwordHash');

    assert.ok(stored);
    assert.equal(stored.googleId, payload.sub);
    assert.equal(stored.passwordHash, undefined);

    const decoded = jwt.verify(token, env.jwtSecret);
    assert.equal(String(decoded.userId), String(user._id));
  });

  it('uses the initial request language only for new Google accounts and preserves the saved preference', async (t) => {
    const payload = identity('language-preference');
    mockGoogle(t, payload);

    const first = await googleLogin('he-IL,en;q=0.8');
    assert.equal(first.status, 200);
    assert.equal(first.body.message, 'ההתחברות באמצעות Google הצליחה');
    const { user, token } = first.body.data;
    assert.equal(user.authProvider, 'google');
    assert.equal(user.preferredLanguage, 'he');
    assertNoSecrets(user);
    assert.equal((await User.findById(user._id)).preferredLanguage, 'he');

    const returning = await googleLogin('en');
    assert.equal(returning.status, 200);
    assert.equal(returning.body.data.user._id, user._id);
    assert.equal(returning.body.data.user.preferredLanguage, 'he');
    assert.equal(returning.body.message, 'Google authentication successful');

    const profile = await request('GET', '/users/me', undefined, token, 'en');
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.preferredLanguage, 'he');
    assert.equal(profile.body.data.authProvider, 'google');

    const updated = await request('PATCH', '/users/me', { preferredLanguage: 'en' }, token, 'he');
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.preferredLanguage, 'en');
    assert.equal(updated.body.data.authProvider, 'google');
    assert.equal((await User.findById(user._id)).preferredLanguage, 'en');

    const last = await googleLogin('he');
    assert.equal(last.status, 200);
    assert.equal(last.body.data.user.preferredLanguage, 'en');
  });

  it('localizes Google credential validation and verification errors without changing codes', async (t) => {
    const invalid = await request('POST', '/auth/google', { credential: 123 }, undefined, 'he');
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
    assert.ok(invalid.body.error.details.some(detail =>
      detail.field === 'credential' && detail.message === 'פרטי האימות של Google חייבים להיות מחרוזת'
    ));

    t.mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => {
      throw new Error('Invalid Google token');
    });
    const denied = await googleLogin('he');
    assert.equal(denied.status, 401);
    assert.equal(denied.body.error.code, 'INVALID_GOOGLE_CREDENTIAL');
    assert.equal(denied.body.error.message, 'ההתחברות באמצעות Google נכשלה. יש לנסות שוב.');
  });

  it('reuses the existing account on subsequent Google login', async (t) => {
    const first = await createGoogleAccount(t, 'repeat');
    const second = await googleLogin();

    assert.equal(second.status, 200);
    assert.equal(second.body.data.user._id, first.user._id);

    assert.equal(
      await User.countDocuments({ googleId: first.payload.sub }),
      1
    );
  });

  it('preserves the selected avatar on subsequent Google login', async (t) => {
    const first = await createGoogleAccount(t, 'avatar-repeat');

    assert.equal(first.user.avatarId, 'original');

    const result = await request(
      'PATCH', '/users/me', { avatarId: 'scarf' }, first.token
    );

    assert.equal(result.status, 200);

    const stored = await User.findById(first.user._id);

    assert.equal(stored.avatarId, 'scarf');

    const second = await googleLogin();

    assert.equal(second.status, 200);
    assert.equal(second.body.data.user.avatarId, 'scarf');
  });

  it('creates only one account during concurrent Google registration', async (t) => {
    const payload = identity('concurrent');
    mockGoogle(t, payload);

    const results = await Promise.all(
      Array.from({ length: 5 }, () => googleLogin())
    );

    for (const result of results) {
      assert.equal(result.status, 200, JSON.stringify(result.body));
    }

    const ids = new Set(
      results.map((result) => result.body.data.user._id)
    );

    assert.equal(ids.size, 1);

    assert.equal(
      await User.countDocuments({ googleId: payload.sub }),
      1
    );

    assert.equal(
      await User.countDocuments({ email: payload.email }),
      1
    );
  });

  it('rejects Google login for an existing password account', async (t) => {
    const payload = identity('existing-local');

    const registered = await request('POST', '/auth/register', {
      name: 'Local User',
      email: payload.email,
      password: 'Password123!',
    });

    assert.equal(registered.status, 201);

    mockGoogle(t, payload);

    const result = await googleLogin();

    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'EMAIL_ALREADY_EXISTS');

    const stored = await User.findOne({ email: payload.email })
      .select('+passwordHash');

    assert.equal(stored.googleId, undefined);
    assert.ok(stored.passwordHash);

    assert.equal(
      await User.countDocuments({ email: payload.email }),
      1
    );
  });

  it('rejects different Google subjects claiming the same email', async (t) => {
    const first = await createGoogleAccount(t, 'same-email');

    const differentSubject = identity('different-subject', {
      email: first.payload.email,
    });

    OAuth2Client.prototype.verifyIdToken.mock.mockImplementation(
      async () => ({
        getPayload: () => differentSubject,
      })
    );

    const result = await googleLogin();

    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'EMAIL_ALREADY_EXISTS');

    assert.equal(
      await User.countDocuments({ email: first.payload.email }),
      1
    );
  });

  it('rejects a changed email for an existing Google subject', async (t) => {
    const first = await createGoogleAccount(t, 'changed-email');

    OAuth2Client.prototype.verifyIdToken.mock.mockImplementation(
      async () => ({
        getPayload: () => ({
          ...first.payload,
          email: 'changed-address@gmail.com',
        }),
      })
    );

    const result = await googleLogin();

    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'GOOGLE_EMAIL_CHANGED');

    const stored = await User.findById(first.user._id);

    assert.equal(stored.email, first.payload.email);
  });

  it('rejects malformed credentials before calling Google', async (t) => {
    const verify = mockGoogle(t, identity('malformed'));

    for (const data of [
      {},
      { credential: null },
      { credential: 123 },
      { credential: '' },
      { credential: '   ' },
      { credential: 'x'.repeat(10001) },
    ]) {
      const result = await request('POST', '/auth/google', data);

      assert.equal(result.status, 400);
      assert.equal(result.body.error.code, 'VALIDATION_ERROR');
    }

    assert.equal(verify.mock.callCount(), 0);
  });

  it('rejects failed Google verification without creating a user', async (t) => {
    const countBefore = await User.countDocuments();

    t.mock.method(
      OAuth2Client.prototype,
      'verifyIdToken',
      async () => {
        throw new Error('Invalid Google token');
      }
    );

    const result = await googleLogin();

    assert.equal(result.status, 401);
    assert.equal(result.body.error.code, 'INVALID_GOOGLE_CREDENTIAL');
    assert.equal(await User.countDocuments(), countBefore);
  });

  it('rejects unverified Google email addresses', async (t) => {
    const payload = identity('unverified', {
      email_verified: false,
    });

    mockGoogle(t, payload);

    const result = await googleLogin();

    assert.equal(result.status, 401);
    assert.equal(result.body.error.code, 'INVALID_GOOGLE_CREDENTIAL');

    assert.equal(
      await User.countDocuments({ email: payload.email }),
      0
    );
  });

  it('rejects non-authoritative external email addresses', async (t) => {
    const payload = identity('external', {
      email: 'external@example.com',
    });

    mockGoogle(t, payload);

    const result = await googleLogin();

    assert.equal(result.status, 403);
    assert.equal(
      result.body.error.code,
      'GOOGLE_EMAIL_VERIFICATION_REQUIRED'
    );

    assert.equal(
      await User.countDocuments({ email: payload.email }),
      0
    );
  });

  it('returns 503 when Google authentication is not configured', async (t) => {
    const original = env.googleClientId;
    env.googleClientId = '';

    t.after(() => {
      env.googleClientId = original;
    });

    const verify = mockGoogle(t, identity('disabled'));

    const result = await googleLogin();

    assert.equal(result.status, 503);
    assert.equal(result.body.error.code, 'GOOGLE_AUTH_UNAVAILABLE');
    assert.equal(verify.mock.callCount(), 0);
  });

  it('returns the Google profile using the WatchDog JWT', async (t) => {
    const { user, token } =
      await createGoogleAccount(t, 'profile');

    const result = await request(
      'GET', '/users/me', undefined, token
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data._id, user._id);
    assert.equal(result.body.data.authProvider, 'google');
    assertNoSecrets(result.body.data);
  });

  it('allows Google users to update their name and notification preferences', async (t) => {
    const { user, token } =
      await createGoogleAccount(t, 'profile-update');

    const result = await request(
      'PATCH',
      '/users/me',
      {
        name: 'Updated Google User',
        emailNotificationsEnabled: false,
      },
      token
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.authProvider, 'google');

    const stored = await User.findById(user._id);

    assert.equal(stored.name, 'Updated Google User');
    assert.equal(stored.emailNotificationsEnabled, false);
  });

  it('rejects password login for a Google-only account', async (t) => {
    const { user } =
      await createGoogleAccount(t, 'password-login');

    const result = await request('POST', '/auth/login', {
      email: user.email,
      password: 'Password123!',
    });

    assert.equal(result.status, 401);
    assert.equal(result.body.error.code, 'INVALID_CREDENTIALS');
  });

  it('does not generate password reset tokens for Google accounts', async (t) => {
    const { user } =
      await createGoogleAccount(t, 'forgot-password');

    const emailCount = sentEmails.length;

    const result = await request(
      'POST',
      '/auth/forgot-password',
      { email: user.email }
    );

    assert.equal(result.status, 200);

    const stored = await User.findById(user._id)
      .select('+resetPasswordToken +resetPasswordExpires');

    assert.equal(stored.resetPasswordToken, null);
    assert.equal(stored.resetPasswordExpires, null);
    assert.equal(sentEmails.length, emailCount);
  });

  it('rejects password changes for Google accounts', async (t) => {
    const { token } =
      await createGoogleAccount(t, 'password-change');

    const result = await request(
      'PATCH',
      '/users/me/password',
      {
        currentPassword: 'OldPassword123!',
        newPassword: 'NewPassword123!',
      },
      token
    );

    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, 'GOOGLE_MANAGED_ACCOUNT');
  });

  it('rejects email changes for Google accounts', async (t) => {
    const { token } =
      await createGoogleAccount(t, 'email-change');

    const result = await request(
      'POST',
      '/users/me/email-change',
      {
        newEmail: 'another@gmail.com',
        currentPassword: 'Password123!',
      },
      token
    );

    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, 'GOOGLE_MANAGED_ACCOUNT');
  });

  it('rejects password reset even if a Google account has a stored reset token', async (t) => {
    const { user } =
      await createGoogleAccount(t, 'reset-protection');

    const rawToken = randomUUID();
    const tokenHash = createHash('sha256')
      .update(rawToken)
      .digest('hex');

    await User.updateOne(
      { _id: user._id },
      {
        $set: {
          resetPasswordToken: tokenHash,
          resetPasswordExpires: new Date(Date.now() + 60000),
        },
      }
    );

    const result = await request(
      'POST',
      '/auth/reset-password',
      {
        token: rawToken,
        newPassword: 'NewPassword123!',
      }
    );

    assert.equal(result.status, 400);
    assert.equal(result.body.error.code, 'INVALID_OR_EXPIRED_TOKEN');

    const stored = await User.findById(user._id)
      .select('+passwordHash');

    assert.equal(stored.passwordHash, undefined);
  });

  it('links pending shared invitations without accepting them automatically', async (t) => {
    const owner = await User.create({
      name: 'Subscription Owner',
      email: 'subscription-owner@example.com',
      passwordHash: 'test-password-hash',
    });

    const payload = identity('invited-user');

    const subscription = await Subscription.create({
      ownerUserId: owner._id,
      name: 'Shared Streaming',
      category: 'Streaming',
      price: 60,
      currency: 'ILS',
      frequency: 'monthly',
      installmentsCount: 1,
      originalBillingDate: new Date('2030-01-01'),
      nextBillingDate: new Date('2030-02-01'),
      status: 'Active',
      participants: [
        {
          userId: null,
          email: payload.email,
          invitationStatus: 'Pending',
          paymentStatus: 'Unpaid',
        },
        {
          userId: null,
          email: 'unrelated@example.com',
          invitationStatus: 'Pending',
          paymentStatus: 'Unpaid',
        },
      ],
    });

    mockGoogle(t, payload);

    const result = await googleLogin();

    assert.equal(result.status, 200);

    const stored = await Subscription.findById(subscription._id);

    const invited = stored.participants.find(
      (participant) => participant.email === payload.email
    );

    const unrelated = stored.participants.find(
      (participant) => participant.email === 'unrelated@example.com'
    );

    assert.equal(
      String(invited.userId),
      result.body.data.user._id
    );

    assert.equal(invited.invitationStatus, 'Pending');
    assert.equal(invited.paymentStatus, 'Unpaid');
    assert.equal(invited.paidAt, null);

    assert.equal(unrelated.userId, null);
    assert.equal(unrelated.invitationStatus, 'Pending');
  });

  it('enforces a unique Google subject at database level', async () => {
    await User.create({
      name: 'First Google User',
      email: 'unique-first@gmail.com',
      googleId: 'unique-google-subject',
    });

    await assert.rejects(
      User.create({
        name: 'Second Google User',
        email: 'unique-second@gmail.com',
        googleId: 'unique-google-subject',
      }),
      { code: 11000 }
    );
  });
});
