const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');

const userRepository = require('../../../src/repositories/user.repository');
const emailService = require('../../../src/services-shared/email.service');
const { authService } = require('../../../src/modules/auth/auth.service');

const knownEmail = 'known@example.com';
const unknownEmail = 'unknown@example.com';
const userId = '674f1a2b3c4d5e6f7a8b9201';

describe('Password reset email failure (Issue 5.1)', () => {
  it('returns the same generic result for known and unknown emails when SMTP fails', async (t) => {
    t.mock.method(userRepository, 'findUserByEmail', async (email) => (
      email === knownEmail ? { _id: userId, email: knownEmail } : null
    ));
    const update = t.mock.method(userRepository, 'updateUserById', async () => ({ _id: userId }));
    const send = t.mock.method(emailService, 'sendEmail', async () => {
      throw new Error('SMTP unavailable');
    });
    const log = t.mock.method(console, 'error', () => {});

    const existing = await authService.forgotPassword({ email: knownEmail });
    const unknown = await authService.forgotPassword({ email: unknownEmail });

    assert.deepEqual(existing, unknown);
    assert.equal(typeof existing.message, 'string');
    assert.equal(send.mock.callCount(), 1);
    assert.equal(update.mock.callCount(), 1);

    const [recipient] = send.mock.calls[0].arguments;
    const token = recipient.text.match(/token=([a-f0-9]+)/i)[1];
    const [updatedUserId, fields] = update.mock.calls[0].arguments;
    assert.equal(updatedUserId, userId);
    assert.equal(fields.resetPasswordToken, createHash('sha256').update(token).digest('hex'));
    assert.ok(fields.resetPasswordExpires > new Date());

    assert.equal(log.mock.callCount(), 1);
    // Avoid logging email addresses or reset tokens.
    const logged = JSON.stringify(log.mock.calls[0].arguments);
    assert.ok(!logged.includes(knownEmail));
    assert.ok(!logged.includes(token));
  });

  it('does not conceal repository failures or attempt email delivery if token persistence fails', async (t) => {
    t.mock.method(userRepository, 'findUserByEmail', async () => ({
      _id: userId,
      email: knownEmail,
    }));
    const failure = new Error('Database unavailable');
    t.mock.method(userRepository, 'updateUserById', async () => { throw failure; });
    const send = t.mock.method(emailService, 'sendEmail', async () => {});

    await assert.rejects(authService.forgotPassword({ email: knownEmail }), (err) => err === failure);
    assert.equal(send.mock.callCount(), 0);
  });
});
