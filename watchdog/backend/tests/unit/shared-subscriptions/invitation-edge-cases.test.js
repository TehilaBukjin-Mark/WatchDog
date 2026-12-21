const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const repository = require('../../../src/repositories/subscription.repository');
const notificationService = require('../../../src/modules/notifications/notification.service');
const emailService = require('../../../src/services-shared/email.service');
const users = require('../../../src/repositories/user.repository');
const { addParticipants } = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

const subscriptionId = '507f1f77bcf86cd799439011';
const ownerId = '507f1f77bcf86cd799439012';
const memberId = '507f1f77bcf86cd799439013';
const otherId = '507f1f77bcf86cd799439014';
const now = new Date('2026-12-10T00:00:00.000Z');
const owner = { _id: ownerId, email: 'Owner@Example.com' };
const participant = (userId, email, invitationStatus = 'Pending') => ({
  userId, email, invitationStatus, paymentStatus: 'Unpaid', paidAt: null,
});
const ownerEntry = () => participant(ownerId, 'owner@example.com', 'Accepted');
const memberEntry = () => participant(memberId, 'member@example.com');
const sub = (overrides = {}) => ({
  _id: subscriptionId, ownerUserId: ownerId, status: 'Active',
  price: 100, currency: 'ILS', frequency: 'monthly', participants: [],
  ...overrides,
});

function setup(t, options = {}) {
  const dispatch = t.mock.method(notificationService, 'dispatchNotification', async () => ({}));
  const sendEmail = t.mock.method(emailService, 'sendEmail', async () => ({}));
  const find = t.mock.method(repository, 'findSubscriptionById',
    options.find || (async () => sub()));
  const findOwner = t.mock.method(users, 'findUserById',
    options.findOwner || (async () => owner));
  const lookup = t.mock.method(users, 'findUserByEmail',
    options.lookup || (async (email) => email === 'member@example.com'
      ? { _id: memberId, email } : null));
  const write = t.mock.method(repository, 'addParticipants',
    options.write || (async () => { throw new Error('Unexpected participant write'); }));
  return { find, findOwner, lookup, write, dispatch, sendEmail };
}

const invite = (emails, caller = ownerId, id = subscriptionId) =>
  addParticipants(id, caller, emails, now);
const expectError = (operation, statusCode, code) =>
  assert.rejects(operation, { statusCode, code });

describe('Invitation edge cases (Issue 5.2)', () => {
  it('rejects an invalid subscription identifier before any repository access', async (t) => {
    const { find, write } = setup(t);
    await expectError(() => invite(['member@example.com'], ownerId, 'invalid'), 400, 'VALIDATION_ERROR');
    assert.equal(find.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects missing, non-array, and empty email lists', async (t) => {
    const { find, write } = setup(t);
    for (const emails of [undefined, null, 'member@example.com', []]) {
      await expectError(() => invite(emails), 400, 'VALIDATION_ERROR');
    }
    assert.equal(find.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('returns 404 for a missing subscription without creating participants', async (t) => {
    const { findOwner, write } = setup(t, { find: async () => null });
    await expectError(() => invite(['member@example.com']), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(findOwner.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects a non-owner before looking up invited users or writing', async (t) => {
    const { findOwner, lookup, write } = setup(t);
    await expectError(() => invite(['member@example.com'], otherId), 403, 'NOT_SUBSCRIPTION_OWNER');
    assert.equal(findOwner.mock.callCount(), 0);
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects invitations to a canceled subscription without a write', async (t) => {
    const { lookup, write } = setup(t, { find: async () => sub({ status: 'Canceled' }) });
    await expectError(() => invite(['member@example.com']), 400, 'BUSINESS_RULE_VIOLATION');
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('returns 404 when the owner record no longer exists', async (t) => {
    const { lookup, write } = setup(t, { findOwner: async () => null });
    await expectError(() => invite(['member@example.com']), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects a list with no remaining email after normalization', async (t) => {
    const { lookup, write } = setup(t);
    await expectError(() => invite([null, '', '   ', 42]), 400, 'VALIDATION_ERROR');
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects an invitation to the owner even with different casing and spaces', async (t) => {
    const { lookup, write } = setup(t);
    await expectError(() => invite([' OWNER@example.COM ']), 400, 'SELF_INVITATION_NOT_ALLOWED');
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects the entire batch when an email belongs to an existing participant', async (t) => {
    const { lookup, write } = setup(t, {
      find: async () => sub({ participants: [ownerEntry(), memberEntry()] }),
    });
    await expectError(
      () => invite(['guest@example.com', ' MEMBER@EXAMPLE.COM ']),
      409, 'PARTICIPANT_ALREADY_EXISTS'
    );
    assert.equal(lookup.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('normalizes and deduplicates the batch and creates registered and unregistered Pending participants', async (t) => {
    const { lookup, write } = setup(t, {
      write: async (_id, additions) => sub({ participants: additions }),
    });
    const result = await invite([
      ' MEMBER@Example.com ', 'member@example.com', ' Guest@example.com ',
      'GUEST@EXAMPLE.COM',
    ]);
    assert.deepEqual(lookup.mock.calls.map((call) => call.arguments[0]),
      ['member@example.com', 'guest@example.com']);
    assert.equal(write.mock.callCount(), 1);
    assert.deepEqual(write.mock.calls[0].arguments, [
      subscriptionId,
      [ownerEntry(), memberEntry(), participant(null, 'guest@example.com')],
    ]);
    assert.equal(result.subscriptionId, subscriptionId);
    assert.equal(result.totalActivePrice, 100);
    assert.equal(result.acceptedParticipantsCount, 1);
    assert.deepEqual(result.participants.map((p) => [p.userId, p.isOwner, p.shareAmount]),
      [[ownerId, true, 100], [memberId, false, 0], [null, false, 0]]);
  });

  it('adds only new participants to a previously shared subscription', async (t) => {
    const existing = [ownerEntry(), participant(memberId, 'member@example.com', 'Accepted')];
    const { write } = setup(t, {
      find: async () => sub({ participants: existing }),
      write: async (_id, additions) => sub({ participants: [...existing, ...additions] }),
    });
    const result = await invite(['guest@example.com']);
    assert.deepEqual(write.mock.calls[0].arguments[1], [participant(null, 'guest@example.com')]);
    assert.equal(result.acceptedParticipantsCount, 2);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [50, 50, 0]);
  });

  it('retries a concurrent conversion without inserting a second owner', async (t) => {
    const existing = [ownerEntry(), participant(otherId, 'other@example.com')];
    let reads = 0;
    let writes = 0;
    const { write } = setup(t, {
      find: async () => ++reads === 1 ? sub() : sub({ participants: existing }),
      write: async (_id, additions) => ++writes === 1
        ? null : sub({ participants: [...existing, ...additions] }),
    });
    const result = await invite(['member@example.com']);
    assert.equal(write.mock.callCount(), 2);
    assert.deepEqual(write.mock.calls[0].arguments[1], [ownerEntry(), memberEntry()]);
    assert.deepEqual(write.mock.calls[1].arguments[1], [memberEntry()]);
    assert.equal(result.participants.filter((p) => p.isOwner).length, 1);
    assert.deepEqual(result.participants.map((p) => p.email),
      ['owner@example.com', 'other@example.com', 'member@example.com']);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [100, 0, 0]);
  });

  it('returns 409 without retry when an invite was inserted concurrently by email', async (t) => {
    let reads = 0;
    const { write } = setup(t, {
      find: async () => ++reads === 1 ? sub() : sub({
        participants: [ownerEntry(), participant(null, 'member@example.com')],
      }),
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 409, 'PARTICIPANT_ALREADY_EXISTS');
    assert.equal(write.mock.callCount(), 1);
  });

  it('returns 409 without retry when the existing participant has the same user ID but a different email', async (t) => {
    const existing = [ownerEntry(), participant(memberId, 'old-address@example.com')];
    const { write } = setup(t, {
      find: async () => sub({ participants: existing }),
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 409, 'PARTICIPANT_ALREADY_EXISTS');
    assert.equal(write.mock.callCount(), 1);
  });

  it('returns 404 when the subscription disappears during the write', async (t) => {
    let reads = 0;
    const { write } = setup(t, {
      find: async () => ++reads === 1 ? sub() : null,
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(write.mock.callCount(), 1);
  });

  it('returns 409 when the concurrent retry also fails', async (t) => {
    let reads = 0;
    const { write } = setup(t, {
      find: async () => ++reads === 1 ? sub() : sub({
        participants: [ownerEntry(), participant(otherId, 'other@example.com')],
      }),
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 409, 'PARTICIPANT_ALREADY_EXISTS');
    assert.equal(write.mock.callCount(), 2);
    assert.deepEqual(write.mock.calls[1].arguments[1], [memberEntry()]);
  });

  it('returns 400, not a duplicate conflict, when cancellation wins the first invitation write', async (t) => {
    const participants = [ownerEntry(), participant(otherId, 'other@example.com')];
    let reads = 0;
    const { write, dispatch, sendEmail } = setup(t, {
      find: async () => ++reads === 1 ? sub({ participants }) : sub({ participants, status: 'Canceled' }),
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 400, 'BUSINESS_RULE_VIOLATION');
    assert.equal(write.mock.callCount(), 1);
    assert.equal(dispatch.mock.callCount(), 0);
    assert.equal(sendEmail.mock.callCount(), 0);
  });

  it('returns 400 when cancellation wins the retry after a concurrent conversion', async (t) => {
    const participants = [ownerEntry(), participant(otherId, 'other@example.com')];
    let reads = 0;
    const { write, dispatch, sendEmail } = setup(t, {
      find: async () => {
        reads += 1;
        if (reads === 1) return sub();
        return sub({ participants, status: reads === 2 ? 'Active' : 'Canceled' });
      },
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 400, 'BUSINESS_RULE_VIOLATION');
    assert.equal(write.mock.callCount(), 2);
    assert.deepEqual(write.mock.calls[1].arguments[1], [memberEntry()]);
    assert.equal(dispatch.mock.callCount(), 0);
    assert.equal(sendEmail.mock.callCount(), 0);
  });

  it('returns 404 when the subscription disappears during the concurrent invitation retry', async (t) => {
    let reads = 0;
    const { write, dispatch } = setup(t, {
      find: async () => {
        reads += 1;
        if (reads === 1) return sub();
        if (reads === 2) return sub({ participants: [ownerEntry(), participant(otherId, 'other@example.com')] });
        return null;
      },
      write: async () => null,
    });
    await expectError(() => invite(['member@example.com']), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(write.mock.callCount(), 2);
    assert.equal(dispatch.mock.callCount(), 0);
  });

});
