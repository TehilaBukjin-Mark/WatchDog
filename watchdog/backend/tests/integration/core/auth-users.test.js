const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID, createHash } = require('node:crypto');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Subscription = require('../../../src/models/subscription.model');

const User = require('../../../src/models/user.model');
const emailService = require('../../../src/services-shared/email.service');
const Notification = require('../../../src/models/notification.model');
const notificationService = require('../../../src/modules/notifications/notification.service');
const app = require('../../../src/app');

describe('Auth & Users Integration Tests (Issue 2.4)', () => {
  const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;
  const email = 'integration@example.com';
  const password = 'Password123!';
  const sentEmails = [];
  const originalSendEmail = emailService.sendEmail;

  let server;
  let baseUrl;
  let accessToken;

  const hashToken = (token) =>
    createHash('sha256').update(token).digest('hex');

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

  const assertNoSecrets = (user) => {
    for (const field of [
      'passwordHash',
      'resetPasswordToken',
      'resetPasswordExpires',
      'emailVerificationToken',
      'emailVerificationExpires',
    ]) {
      assert.equal(user[field], undefined);
    }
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

  it('registers a user and stores a hashed password', async () => {
    const result = await request('POST', '/auth/register', {
      name: 'Integration User',
      email: 'Integration@Example.com',
      password,
    });

    assert.equal(result.status, 201);
    assert.equal(result.body.success, true);
    assert.equal(result.body.data.user.email, email);
    assertNoSecrets(result.body.data.user);

    const user = await User.findOne({ email })
      .select('+passwordHash');

    assert.ok(user);
    assert.notEqual(user.passwordHash, password);
    assert.ok(await bcrypt.compare(password, user.passwordHash));

    accessToken = result.body.data.token;
    assert.ok(accessToken);
  });

  it('rejects duplicate registration', async () => {
    const result = await request('POST', '/auth/register', {
      name: 'Duplicate User',
      email,
      password,
    });

    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'EMAIL_ALREADY_EXISTS');
  });

  it('logs in with valid credentials', async () => {
    const result = await request('POST', '/auth/login', {
      email,
      password,
    });

    assert.equal(result.status, 200);
    assert.ok(result.body.data.token);
    assertNoSecrets(result.body.data.user);
  });

  it('rejects incorrect credentials', async () => {
    const result = await request('POST', '/auth/login', {
      email,
      password: 'WrongPassword123!',
    });

    assert.equal(result.status, 401);
    assert.equal(result.body.error.code, 'INVALID_CREDENTIALS');
  });

  it('returns the authenticated user profile', async () => {
    const result = await request(
      'GET', '/users/me', undefined, accessToken
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.email, email);
    assertNoSecrets(result.body.data);
  });

  it('updates the profile in MongoDB', async () => {
    const result = await request(
      'PATCH',
      '/users/me',
      {
        name: 'Updated Name',
        emailNotificationsEnabled: false,
      },
      accessToken
    );

    assert.equal(result.status, 200);

    const user = await User.findOne({ email });

    assert.equal(user.name, 'Updated Name');
    assert.equal(user.emailNotificationsEnabled, false);
  });

  it('persists avatar selections in MongoDB', async () => {
    const before = await User.findOne({ email }).lean();

    for (const avatarId of ['blue', 'scarf', 'corgi', 'shepherd', 'poodle', 'original']) {
      const result = await request(
        'PATCH', '/users/me', { avatarId }, accessToken
      );

      assert.equal(result.status, 200);

      const saved = await User.findOne({ email }).lean();

      assert.equal(saved.avatarId, avatarId);
      assert.equal(saved.name, before.name);
      assert.equal(saved.email, before.email);
      assert.equal(
        saved.emailNotificationsEnabled,
        before.emailNotificationsEnabled
      );
    }

    for (const avatarId of [null, '', 123, {}, [], 'unknown', ' blue ']) {
      const result = await request(
        'PATCH', '/users/me', { avatarId }, accessToken
      );

      assert.equal(result.status, 400);

      const saved = await User.findOne({ email }).lean();
      assert.equal(saved.avatarId, 'original');
    }
  });

  it('changes the password and allows login with the new password', async () => {
    const newPassword = 'ChangedPassword123!';

    const result = await request(
      'PATCH',
      '/users/me/password',
      {
        currentPassword: password,
        newPassword,
      },
      accessToken
    );

    assert.equal(result.status, 200);

    const oldLogin = await request('POST', '/auth/login', {
      email,
      password,
    });

    const newLogin = await request('POST', '/auth/login', {
      email,
      password: newPassword,
    });

    assert.equal(oldLogin.status, 401);
    assert.equal(newLogin.status, 200);
  });

  it('stores a hashed reset token and sends the raw token by email', async () => {
    sentEmails.length = 0;

    const result = await request('POST', '/auth/forgot-password', {
      email,
    });

    assert.equal(result.status, 200);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, email);

    const match = sentEmails[0].text.match(/token=([a-f0-9]+)/i);
    assert.ok(match);

    const rawToken = match[1];

    const user = await User.findOne({ email })
      .select('+resetPasswordToken +resetPasswordExpires');

    assert.equal(user.resetPasswordToken, hashToken(rawToken));
    assert.notEqual(user.resetPasswordToken, rawToken);
    assert.ok(user.resetPasswordExpires > new Date());
  });

  it('rejects an expired reset token', async () => {
    const token = randomUUID();

    await User.updateOne(
      { email },
      {
        $set: {
          resetPasswordToken: hashToken(token),
          resetPasswordExpires: new Date(Date.now() - 60000),
        },
      }
    );

    const result = await request('POST', '/auth/reset-password', {
      token,
      newPassword: 'ExpiredPassword123!',
    });

    assert.equal(result.status, 400);
    assert.equal(result.body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
  });

  it('allows a reset token to be consumed only once', async () => {
    const token = randomUUID();

    await User.updateOne(
      { email },
      {
        $set: {
          resetPasswordToken: hashToken(token),
          resetPasswordExpires: new Date(Date.now() + 600000),
        },
      }
    );

    const first = await request('POST', '/auth/reset-password', {
      token,
      newPassword: 'ResetPassword123!',
    });

    const second = await request('POST', '/auth/reset-password', {
      token,
      newPassword: 'AnotherPassword123!',
    });

    assert.equal(first.status, 200);
    assert.equal(second.status, 400);
    assert.equal(second.body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
  });

  it('prevents concurrent requests from consuming the same reset token', async () => {
    const token = randomUUID();

    await User.updateOne(
      { email },
      {
        $set: {
          resetPasswordToken: hashToken(token),
          resetPasswordExpires: new Date(Date.now() + 600000),
        },
      }
    );

    const results = await Promise.all([
      request('POST', '/auth/reset-password', {
        token,
        newPassword: 'ConcurrentPassword1!',
      }),
      request('POST', '/auth/reset-password', {
        token,
        newPassword: 'ConcurrentPassword2!',
      }),
    ]);

    const statuses = results.map((result) => result.status).sort();

    assert.deepEqual(statuses, [200, 400]);

    const rejected = results.find((result) => result.status === 400);

    assert.equal(
      rejected.body.error.code,
      'INVALID_OR_EXPIRED_TOKEN'
    );
  });

    // Create an independent user for each email change test.
  const createEmailChangeUser = async () => {
    const originalEmail = `${randomUUID()}@example.com`;
    const newEmail = `${randomUUID()}@example.com`;
    const currentPassword = 'EmailChangePassword123!';

    const result = await request('POST', '/auth/register', {
      name: 'Email Change User',
      email: originalEmail,
      password: currentPassword,
    });

    assert.equal(result.status, 201);
    assert.ok(result.body.data.token);

    return {
      userId: result.body.data.user._id,
      accessToken: result.body.data.token,
      originalEmail,
      newEmail,
      currentPassword,
    };
  };

  // Request an email change and extract the verification token.
  const requestEmailChange = async (user) => {
    sentEmails.length = 0;

    const result = await request(
      'POST',
      '/users/me/email-change',
      {
        newEmail: user.newEmail,
        currentPassword: user.currentPassword,
      },
      user.accessToken
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.data.pendingEmail, user.newEmail);
    assert.equal(sentEmails.length, 1);
    assert.equal(sentEmails[0].to, user.newEmail);

    const match = sentEmails[0].text.match(/token=([a-f0-9]+)/i);

    assert.ok(match, 'The verification email must contain a token');

    return match[1];
  };

  it('stores a hashed email verification token without changing the current email', async () => {
    const user = await createEmailChangeUser();
    const rawToken = await requestEmailChange(user);

    const storedUser = await User.findById(user.userId)
      .select('+emailVerificationToken +emailVerificationExpires');

    assert.ok(storedUser);
    assert.equal(storedUser.email, user.originalEmail);
    assert.equal(storedUser.pendingEmail, user.newEmail);

    assert.equal(
      storedUser.emailVerificationToken,
      hashToken(rawToken)
    );

    assert.notEqual(
      storedUser.emailVerificationToken,
      rawToken
    );

    assert.ok(
      storedUser.emailVerificationExpires > new Date()
    );

    const profile = await request(
      'GET',
      '/users/me',
      undefined,
      user.accessToken
    );

    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.email, user.originalEmail);
    assertNoSecrets(profile.body.data);
  });

  it('verifies the new email, preserves the user ID and allows login with the new email', async () => {
    const user = await createEmailChangeUser();
    const token = await requestEmailChange(user);

    const result = await request(
      'POST',
      '/users/verify-email-change',
      { token }
    );

    assert.equal(result.status, 200);
    assert.equal(result.body.success, true);
    assert.equal(result.body.data.email, user.newEmail);

    const storedUser = await User.findById(user.userId)
      .select('+emailVerificationToken +emailVerificationExpires');

    assert.ok(storedUser);
    assert.equal(storedUser._id.toString(), user.userId);
    assert.equal(storedUser.email, user.newEmail);
    assert.equal(storedUser.pendingEmail, null);
    assert.equal(storedUser.emailVerificationToken, null);
    assert.equal(storedUser.emailVerificationExpires, null);

    const oldLogin = await request('POST', '/auth/login', {
      email: user.originalEmail,
      password: user.currentPassword,
    });

    const newLogin = await request('POST', '/auth/login', {
      email: user.newEmail,
      password: user.currentPassword,
    });

    assert.equal(oldLogin.status, 401);
    assert.equal(newLogin.status, 200);
    assert.equal(newLogin.body.data.user._id, user.userId);
    assertNoSecrets(newLogin.body.data.user);

    // The existing JWT must still identify the same user.
    const profile = await request(
      'GET',
      '/users/me',
      undefined,
      user.accessToken
    );

    assert.equal(profile.status, 200);
    assert.equal(profile.body.data._id, user.userId);
    assert.equal(profile.body.data.email, user.newEmail);
  });

  it('rejects an expired email verification token', async () => {
    const user = await createEmailChangeUser();
    const token = await requestEmailChange(user);

    await User.updateOne(
      { _id: user.userId },
      {
        $set: {
          emailVerificationExpires: new Date(Date.now() - 60000),
        },
      }
    );

    const result = await request(
      'POST',
      '/users/verify-email-change',
      { token }
    );

    assert.equal(result.status, 400);

    assert.equal(
      result.body.error.code,
      'INVALID_OR_EXPIRED_TOKEN'
    );

    const storedUser = await User.findById(user.userId);

    assert.equal(storedUser.email, user.originalEmail);
  });

  it('allows an email verification token to be consumed only once', async () => {
    const user = await createEmailChangeUser();
    const token = await requestEmailChange(user);

    const first = await request(
      'POST',
      '/users/verify-email-change',
      { token }
    );

    const second = await request(
      'POST',
      '/users/verify-email-change',
      { token }
    );

    assert.equal(first.status, 200);
    assert.equal(second.status, 400);

    assert.equal(
      second.body.error.code,
      'INVALID_OR_EXPIRED_TOKEN'
    );
  });

  it('prevents concurrent requests from consuming the same email verification token', async () => {
    const user = await createEmailChangeUser();
    const token = await requestEmailChange(user);

    const results = await Promise.all([
      request(
        'POST',
        '/users/verify-email-change',
        { token }
      ),
      request(
        'POST',
        '/users/verify-email-change',
        { token }
      ),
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

    const storedUser = await User.findById(user.userId)
      .select('+emailVerificationToken +emailVerificationExpires');

    assert.equal(storedUser.email, user.newEmail);
    assert.equal(storedUser.pendingEmail, null);
    assert.equal(storedUser.emailVerificationToken, null);
    assert.equal(storedUser.emailVerificationExpires, null);
  });

  it('links pending subscription invitations when a new user registers', async () => {
  const owner = await User.create({
    name: 'Subscription Owner',
    email: `${randomUUID()}@example.com`,
    passwordHash: 'test-password-hash',
  });

  const invitedEmail = `${randomUUID()}@example.com`;
  const unrelatedEmail = `${randomUUID()}@example.com`;

  const subscriptionData = {
    ownerUserId: owner._id,
    name: 'Shared Subscription',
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
        email: invitedEmail,
        invitationStatus: 'Pending',
        paymentStatus: 'Unpaid',
        paidAt: null,
      },
      {
        userId: null,
        email: unrelatedEmail,
        invitationStatus: 'Pending',
        paymentStatus: 'Unpaid',
        paidAt: null,
      },
    ],
  };

  const firstSubscription = await Subscription.create(
    subscriptionData
  );

  const secondSubscription = await Subscription.create({
    ...subscriptionData,
    name: 'Second Shared Subscription',
  });

  const result = await request('POST', '/auth/register', {
    name: 'Invited User',
    email: invitedEmail.toUpperCase(),
    password: 'InvitedPassword123!',
  });

  assert.equal(result.status, 201);
  assert.equal(result.body.success, true);

  const newUser = result.body.data.user;

  assert.equal(newUser.email, invitedEmail);
  assertNoSecrets(newUser);

  for (const subscription of [
    firstSubscription,
    secondSubscription,
  ]) {
    const stored = await Subscription.findById(
      subscription._id
    ).lean();

    assert.ok(stored);

    assert.equal(
      stored.ownerUserId.toString(),
      owner._id.toString()
    );

    assert.equal(stored.participants.length, 2);

    const linkedParticipant = stored.participants.find(
      (participant) => participant.email === invitedEmail
    );

    const unrelatedParticipant = stored.participants.find(
      (participant) => participant.email === unrelatedEmail
    );

    assert.ok(linkedParticipant);
    assert.ok(linkedParticipant.userId);

    assert.equal(
      linkedParticipant.userId.toString(),
      newUser._id.toString()
    );

    assert.equal(
      linkedParticipant.invitationStatus,
      'Pending'
    );

    assert.equal(linkedParticipant.paymentStatus, 'Unpaid');
    assert.equal(linkedParticipant.paidAt, null);

    assert.ok(unrelatedParticipant);
    assert.equal(unrelatedParticipant.userId, null);
    assert.equal(
      unrelatedParticipant.invitationStatus,
      'Pending'
    );
  }
});


  // Regression cases added in Issue 5.1.
  it('allows only one concurrent registration for the same normalized email', async () => {
    const concurrentEmail = `${randomUUID()}@example.com`;
    const results = await Promise.all([
      request('POST', '/auth/register', {
        name: 'First User',
        email: concurrentEmail,
        password,
      }),
      request('POST', '/auth/register', {
        name: 'Second User',
        email: concurrentEmail.toUpperCase(),
        password,
      }),
    ]);

    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    const rejected = results.find((result) => result.status === 409);
    const registered = results.find((result) => result.status === 201);
    assert.equal(rejected.body.error.code, 'EMAIL_ALREADY_EXISTS');
    assert.equal(await User.countDocuments({ email: concurrentEmail }), 1);
    const storedUser = await User.findOne({ email: concurrentEmail });
    assert.equal(storedUser._id.toString(), registered.body.data.user._id);
    assertNoSecrets(registered.body.data.user);
  });

  it('rejects a normalized identical email without sending a verification email', async () => {
    const user = await createEmailChangeUser();
    sentEmails.length = 0;

    const result = await request('POST', '/users/me/email-change', {
      newEmail: ` ${user.originalEmail.toUpperCase()} `,
      currentPassword: user.currentPassword,
    }, user.accessToken);

    assert.equal(result.status, 400);
    assert.equal(result.body.error.code, 'VALIDATION_ERROR');
    assert.equal(sentEmails.length, 0);

    const storedUser = await User.findById(user.userId)
      .select('+emailVerificationToken +emailVerificationExpires');
    assert.equal(storedUser.email, user.originalEmail);
    assert.equal(storedUser.pendingEmail, null);
    assert.equal(storedUser.emailVerificationToken, null);
    assert.equal(storedUser.emailVerificationExpires, null);
  });

  it('returns 409 if another user registers the pending email before verification', async () => {
    const user = await createEmailChangeUser();
    const token = await requestEmailChange(user);

    const other = await request('POST', '/auth/register', {
      name: 'Other User',
      email: user.newEmail,
      password,
    });
    assert.equal(other.status, 201);

    const result = await request('POST', '/users/verify-email-change', { token });
    assert.equal(result.status, 409);
    assert.equal(result.body.error.code, 'EMAIL_ALREADY_EXISTS');

    const original = await User.findById(user.userId);
    const emailOwner = await User.findOne({ email: user.newEmail });
    assert.equal(original.email, user.originalEmail);
    assert.equal(emailOwner._id.toString(), other.body.data.user._id);
    assert.equal(await User.countDocuments({ email: user.newEmail }), 1);
  });

  it('returns 404 on protected profile operations after a user is deleted', async () => {
    const user = await createEmailChangeUser();
    await User.deleteOne({ _id: user.userId });
    sentEmails.length = 0;

    const operations = [
      ['GET', '/users/me', undefined],
      ['PATCH', '/users/me', { name: 'Updated Name' }],
      ['PATCH', '/users/me/password', {
        currentPassword: user.currentPassword,
        newPassword: 'DifferentPassword123!',
      }],
      ['POST', '/users/me/email-change', {
        newEmail: user.newEmail,
        currentPassword: user.currentPassword,
      }],
    ];

    for (const [method, path, body] of operations) {
      const result = await request(method, path, body, user.accessToken);
      assert.equal(result.status, 404, `${method} ${path}`);
      assert.equal(result.body.error.code, 'RESOURCE_NOT_FOUND');
    }
    assert.equal(sentEmails.length, 0);
    assert.equal(await User.findById(user.userId), null);
  });


  // Authentication regression (Issue 5.1).
  it('returns the same 200 response for known and unknown emails even when SMTP fails', async (t) => {
    const user = await createEmailChangeUser();
    const send = t.mock.method(emailService, 'sendEmail', async () => {
      throw new Error('SMTP unavailable');
    });
    t.mock.method(console, 'error', () => {});

    const known = await request('POST', '/auth/forgot-password', {
      email: user.originalEmail,
    });
    const unknown = await request('POST', '/auth/forgot-password', {
      email: `${randomUUID()}@example.com`,
    });

    assert.equal(known.status, 200);
    assert.equal(unknown.status, 200);
    assert.deepEqual(known.body, unknown.body);
    assert.deepEqual(known.body.data, {});
    assert.equal(send.mock.callCount(), 1);

    const payload = send.mock.calls[0].arguments[0];
    assert.equal(payload.to, user.originalEmail);
    const token = payload.text.match(/token=([a-f0-9]+)/i)[1];
    const stored = await User.findById(user.userId)
      .select('+resetPasswordToken +resetPasswordExpires');
    assert.equal(stored.resetPasswordToken, hashToken(token));
    assert.ok(stored.resetPasswordExpires > new Date());
    assert.ok(!JSON.stringify(known.body).includes(token));
  });


  it('persists the preferred language and uses it for account and notification emails', async () => {
    const localeEmail = `localization-${randomUUID()}@example.com`;
    const registered = await request('POST', '/auth/register', {
      name: 'Localization User', email: localeEmail, password, preferredLanguage: 'he',
    }, undefined, 'he');
    assert.equal(registered.status, 201);
    assert.equal(registered.body.data.user.preferredLanguage, 'he');
    assert.match(registered.body.message, /[א-ת]/);
    const id = registered.body.data.user._id;
    const token = registered.body.data.token;
    assert.equal((await User.findById(id)).preferredLanguage, 'he');

    const loggedIn = await request('POST', '/auth/login', { email: localeEmail, password });
    assert.equal(loggedIn.body.data.user.preferredLanguage, 'he');
    const profile = await request('GET', '/users/me', undefined, token);
    assert.equal(profile.body.data.preferredLanguage, 'he');

    const invalid = await request('PATCH', '/users/me', { preferredLanguage: ['he'] }, token, 'he');
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.error.code, 'VALIDATION_ERROR');
    assert.ok(invalid.body.error.details.some((detail) =>
      detail.field === 'preferredLanguage' && /[א-ת]/.test(detail.message)));
    assert.equal((await User.findById(id)).preferredLanguage, 'he');

    const avatar = await request('PATCH', '/users/me', { avatarId: 'blue' }, token, 'he');
    assert.equal(avatar.status, 200);
    assert.equal(avatar.body.data.avatarId, 'blue');
    assert.equal(avatar.body.data.preferredLanguage, 'he');
    assert.match(avatar.body.message, /[א-ת]/);
    const invalidAvatar = await request('PATCH', '/users/me', {
      avatarId: 'invalid', preferredLanguage: 'en'
    }, token, 'he');
    assert.equal(invalidAvatar.status, 400);
    assert.equal(invalidAvatar.body.error.code, 'VALIDATION_ERROR');
    assert.ok(invalidAvatar.body.error.details.some(detail =>
      detail.field === 'avatarId' && detail.message === 'יש לבחור אווטאר תקין'));
    const unchanged = await User.findById(id);
    assert.equal(unchanged.preferredLanguage, 'he');
    assert.equal(unchanged.avatarId, 'blue');

    const both = await request('PATCH', '/users/me', {
      preferredLanguage: 'he', avatarId: 'scarf'
    }, token, 'he');
    assert.equal(both.status, 200);
    assert.equal(both.body.data.avatarId, 'scarf');
    assert.equal(both.body.data.preferredLanguage, 'he');

    sentEmails.length = 0;
    const known = await request('POST', '/auth/forgot-password', { email: localeEmail }, undefined, 'en');
    const unknown = await request('POST', '/auth/forgot-password', { email: `${randomUUID()}@example.com` }, undefined, 'en');
    assert.deepEqual(known.body, unknown.body);
    assert.match(sentEmails[0].subject, /[א-ת]/);
    assert.match(sentEmails[0].text, /reset-password\?token=[a-f0-9]+/);

    const emailChange = await request('POST', '/users/me/email-change', {
      newEmail: `${randomUUID()}@example.com`, currentPassword: password,
    }, token);
    assert.equal(emailChange.status, 200);
    assert.match(sentEmails[1].subject, /[א-ת]/);
    assert.match(sentEmails[1].text, /verify-email-change\?token=[a-f0-9]+/);

    const original = 'You have been invited to join the shared subscription Netflix.';
    const created = await notificationService.dispatchNotification({
      userId: id, type: 'SharedInvite',
      title: 'Shared subscription invitation', message: original,
      dedupKey: `i18n-test:${id}`,
    });
    assert.ok(created);
    assert.match(sentEmails[2].subject, /[א-ת]/);
    assert.match(sentEmails[2].text, /Netflix/);

    const he = await request('GET', '/notifications', undefined, token, 'he-IL');
    const en = await request('GET', '/notifications', undefined, token, 'en');
    assert.equal(he.status, 200);
    assert.equal(en.status, 200);
    assert.equal(he.body.data.notifications[0]._id, String(created._id));
    assert.match(he.body.data.notifications[0].message, /[א-ת].*Netflix/);
    assert.equal(en.body.data.notifications[0].message, original);
    assert.equal((await Notification.findById(created._id)).message, original);

    const updated = await request('PATCH', '/users/me', { preferredLanguage: 'en' }, token, 'en');
    assert.equal(updated.status, 200);
    assert.equal(updated.body.data.preferredLanguage, 'en');
    assert.equal(updated.body.data.avatarId, 'scarf');
    const savedProfile = await User.findById(id);
    assert.equal(savedProfile.preferredLanguage, 'en');
    assert.equal(savedProfile.avatarId, 'scarf');
    await request('POST', '/auth/forgot-password', { email: localeEmail }, undefined, 'he');
    assert.equal(sentEmails[3].subject, 'Password Reset - WatchDog');
  });

  it('defaults missing legacy account preferences to English and rejects invalid registration preferences', async () => {
    const localeEmail = `legacy-${randomUUID()}@example.com`;
    const invalid = await request('POST', '/auth/register', {
      name: 'Invalid Locale', email: localeEmail, password, preferredLanguage: 'fr',
    }, undefined, 'he');
    assert.equal(invalid.status, 400);
    assert.equal(await User.countDocuments({ email: localeEmail }), 0);

    const created = await request('POST', '/auth/register', {
      name: 'Legacy Locale', email: localeEmail, password,
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.data.user.preferredLanguage, 'en');
    await User.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(created.body.data.user._id) },
      { $unset: { preferredLanguage: '' } }
    );
    const result = await request('GET', '/users/me', undefined, created.body.data.token);
    assert.equal(result.body.data.preferredLanguage, 'en');
  });

});
