const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const User = require('../../../src/models/User.model');

const createValidUser = (overrides = {}) => ({
  name: 'איילה ביטון',
  email: 'ayala@example.com',
  passwordHash: '$2a$12$hashedpasswordvalue1234567890',
  ...overrides,
});

describe('User Model Unit Tests (Issue 1.1)', () => {
  it('accepts a valid user and sets default values', () => {
    const user = new User(createValidUser());
    assert.equal(user.validateSync(), undefined);
    assert.equal(user.emailNotificationsEnabled, true);
    assert.equal(user.resetPasswordToken, null);
    assert.equal(user.resetPasswordExpires, null);
    assert.equal(user.pendingEmail, null);
    assert.equal(user.emailVerificationToken, null);
    assert.equal(user.emailVerificationExpires, null);
  });

  it('trims name and normalizes email and pendingEmail to lowercase', () => {
    const user = new User(
      createValidUser({
        name: '  איילה ביטון  ',
        email: '  AYALA@Example.COM  ',
        pendingEmail: '  NEW.Ayala@Example.COM  ',
      })
    );

    assert.equal(user.validateSync(), undefined);
    assert.equal(user.name, 'איילה ביטון');
    assert.equal(user.email, 'ayala@example.com');
    assert.equal(user.pendingEmail, 'new.ayala@example.com');
  });

  for (const field of ['name', 'email', 'passwordHash']) {
    it(`rejects missing required field: ${field}`, () => {
      const user = new User(createValidUser({ [field]: undefined }));
      assert.ok(user.validateSync()?.errors[field]);
    });
  }

  for (const badEmail of ['not-an-email', 'user@', '@domain.com', 'user@domain']) {
    it(`rejects invalid email format: ${badEmail}`, () => {
      const user = new User(createValidUser({ email: badEmail }));
      assert.ok(user.validateSync()?.errors.email);

      const userPending = new User(createValidUser({ pendingEmail: badEmail }));
      assert.ok(userPending.validateSync()?.errors.pendingEmail);
    });
  }

  it('marks sensitive auth and verification fields with select: false', () => {
    const secretPaths = [
      'passwordHash',
      'resetPasswordToken',
      'resetPasswordExpires',
      'emailVerificationToken',
      'emailVerificationExpires',
    ];

    for (const pathName of secretPaths) {
      assert.equal(User.schema.path(pathName).options.select, false);
    }
  });

  it('strips sensitive fields in toJSON transform', () => {
    const user = new User(
      createValidUser({
        resetPasswordToken: 'hash1',
        resetPasswordExpires: new Date(),
        emailVerificationToken: 'hash2',
        emailVerificationExpires: new Date(),
      })
    );

    const json = user.toJSON();
    assert.equal(json.name, 'איילה ביטון');
    assert.equal(json.email, 'ayala@example.com');
    assert.equal(json.passwordHash, undefined);
    assert.equal(json.resetPasswordToken, undefined);
    assert.equal(json.resetPasswordExpires, undefined);
    assert.equal(json.emailVerificationToken, undefined);
    assert.equal(json.emailVerificationExpires, undefined);
  });

  it('defines required unique and sparse indexes on users collection', () => {
    assert.equal(User.collection.name, 'users');
    assert.equal(User.schema.options.timestamps, true);

    const indexes = User.schema.indexes();
    const emailIdx = indexes.find(([fields]) => fields.email === 1);
    const resetIdx = indexes.find(([fields]) => fields.resetPasswordToken === 1);
    const verifyIdx = indexes.find(([fields]) => fields.emailVerificationToken === 1);

    assert.ok(emailIdx && emailIdx[1].unique === true);
    assert.ok(resetIdx && resetIdx[1].sparse === true);
    assert.ok(verifyIdx && verifyIdx[1].sparse === true);
  });
});