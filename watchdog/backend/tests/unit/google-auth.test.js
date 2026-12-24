const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { OAuth2Client } = require('google-auth-library');

const env = require('../../src/config/env');
const {
  verifyGoogleCredential,
} = require('../../src/services-shared/google-auth.service');

const CLIENT_ID = 'watchdog-test.apps.googleusercontent.com';

const validPayload = {
  sub: 'google-user-123',
  email: 'test@gmail.com',
  email_verified: true,
  name: 'Test User',
};

const configureGoogle = (t, clientId = CLIENT_ID) => {
  const original = env.googleClientId;
  env.googleClientId = clientId;

  t.after(() => {
    env.googleClientId = original;
  });
};

const mockGoogle = (t, payload = validPayload) =>
  t.mock.method(
    OAuth2Client.prototype,
    'verifyIdToken',
    async () => ({
      getPayload: () => payload,
    })
  );

describe('Google credential verification', () => {
  it('returns a normalized verified Google identity', async (t) => {
    configureGoogle(t);

    const verify = mockGoogle(t, {
      ...validPayload,
      email: ' TEST@GMAIL.COM ',
      name: ' Test User ',
    });

    const result = await verifyGoogleCredential('valid-token');

    assert.deepEqual(result, {
      googleId: 'google-user-123',
      email: 'test@gmail.com',
      name: 'Test User',
    });

    assert.equal(verify.mock.callCount(), 1);

    assert.deepEqual(verify.mock.calls[0].arguments, [{
      idToken: 'valid-token',
      audience: CLIENT_ID,
    }]);
  });

  it('rejects authentication when Google is not configured', async (t) => {
    configureGoogle(t, '');

    const verify = mockGoogle(t);

    await assert.rejects(
      verifyGoogleCredential('valid-token'),
      {
        statusCode: 503,
        code: 'GOOGLE_AUTH_UNAVAILABLE',
      }
    );

    assert.equal(verify.mock.callCount(), 0);
  });

  for (const credential of [
    null,
    undefined,
    '',
    '   ',
    123,
    {},
    'x'.repeat(10001),
  ]) {
    it(`rejects invalid credential: ${typeof credential}`, async (t) => {
      configureGoogle(t);

      const verify = mockGoogle(t);

      await assert.rejects(
        verifyGoogleCredential(credential),
        {
          statusCode: 401,
          code: 'INVALID_GOOGLE_CREDENTIAL',
        }
      );

      assert.equal(verify.mock.callCount(), 0);
    });
  }

  for (const reason of [
    'Invalid signature',
    'Expired token',
    'Wrong audience',
    'Invalid issuer',
  ]) {
    it(`rejects Google verification failure: ${reason}`, async (t) => {
      configureGoogle(t);

      t.mock.method(
        OAuth2Client.prototype,
        'verifyIdToken',
        async () => {
          throw new Error(reason);
        }
      );

      await assert.rejects(
        verifyGoogleCredential('invalid-token'),
        {
          statusCode: 401,
          code: 'INVALID_GOOGLE_CREDENTIAL',
        }
      );
    });
  }

  for (const [label, payload] of [
    ['missing payload', null],
    ['missing subject', { ...validPayload, sub: undefined }],
    ['empty subject', { ...validPayload, sub: ' ' }],
    ['missing email', { ...validPayload, email: undefined }],
    ['empty email', { ...validPayload, email: ' ' }],
    ['unverified email', { ...validPayload, email_verified: false }],
    ['missing verification', { ...validPayload, email_verified: undefined }],
    ['non-boolean verification', { ...validPayload, email_verified: 'true' }],
  ]) {
    it(`rejects ${label}`, async (t) => {
      configureGoogle(t);
      mockGoogle(t, payload);

      await assert.rejects(
        verifyGoogleCredential('test-token'),
        {
          statusCode: 401,
          code: 'INVALID_GOOGLE_CREDENTIAL',
        }
      );
    });
  }

  it('accepts a verified Google Workspace account', async (t) => {
    configureGoogle(t);

    mockGoogle(t, {
      ...validPayload,
      email: 'user@company.com',
      hd: 'company.com',
    });

    const result = await verifyGoogleCredential('test-token');

    assert.equal(result.email, 'user@company.com');
  });

  it('rejects a non-authoritative external email', async (t) => {
    configureGoogle(t);

    mockGoogle(t, {
      ...validPayload,
      email: 'user@example.com',
    });

    await assert.rejects(
      verifyGoogleCredential('test-token'),
      {
        statusCode: 403,
        code: 'GOOGLE_EMAIL_VERIFICATION_REQUIRED',
      }
    );
  });

  it('uses a fallback when the Google name is missing', async (t) => {
    configureGoogle(t);

    mockGoogle(t, {
      ...validPayload,
      name: undefined,
    });

    const result = await verifyGoogleCredential('test-token');

    assert.equal(result.name, 'Google User');
  });

  it('limits the Google name to 100 characters', async (t) => {
    configureGoogle(t);

    mockGoogle(t, {
      ...validPayload,
      name: 'A'.repeat(150),
    });

    const result = await verifyGoogleCredential('test-token');

    assert.equal(result.name.length, 100);
  });
});