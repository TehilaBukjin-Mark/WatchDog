const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const repository = require('../../../src/repositories/subscription.repository');
const notificationService = require('../../../src/modules/notifications/notification.service');
const emailService = require('../../../src/services-shared/email.service');
const { removeParticipant } = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

const subscriptionId = '507f1f77bcf86cd799439011';
const ownerId = '507f1f77bcf86cd799439012';
const memberId = '507f1f77bcf86cd799439013';
const otherId = '507f1f77bcf86cd799439014';
const pendingId = '507f1f77bcf86cd799439015';
const outsiderId = '507f1f77bcf86cd799439016';
const now = new Date('2026-12-10T00:00:00.000Z');
const paidAt = new Date('2026-12-09T08:00:00.000Z');

const participant = (userId, email, invitationStatus = 'Accepted', overrides = {}) => ({
  userId, email, invitationStatus, paymentStatus: 'Unpaid', paidAt: null, ...overrides,
});
const ownerEntry = () => participant(ownerId, 'owner@example.com');
const memberEntry = () => participant(memberId, 'member@example.com');
const otherEntry = () => participant(otherId, 'other@example.com', 'Accepted', { paymentStatus: 'Paid', paidAt });
const pendingEntry = () => participant(pendingId, 'pending@example.com', 'Pending');
const guestEntry = () => participant(null, 'guest+watchdog@example.com', 'Pending');
const subscription = (participants = [ownerEntry(), memberEntry(), otherEntry(), pendingEntry(), guestEntry()]) => ({
  _id: subscriptionId, ownerUserId: ownerId, name: 'Shared subscription',
  category: 'Other', price: 100, currency: 'ILS', frequency: 'monthly',
  status: 'Active', installmentsCount: 1,
  originalBillingDate: new Date('2026-01-01T00:00:00.000Z'),
  nextBillingDate: new Date('2027-01-01T00:00:00.000Z'),
  participants,
});

function setup(t, options = {}) {
  const dispatch = t.mock.method(notificationService, 'dispatchNotification', async () => ({}));
  const email = t.mock.method(emailService, 'sendEmail', async () => ({}));
  const find = t.mock.method(repository, 'findSubscriptionById', options.find || (async () => subscription()));
  const write = t.mock.method(repository, 'removeParticipant',
    options.write || (async () => { throw new Error('Unexpected removal write'); }));
  return { find, write, dispatch, email };
}

const remove = (identifier, caller = ownerId, id = subscriptionId) =>
  removeParticipant(id, caller, identifier, now);
const expectError = (operation, statusCode, code) =>
  assert.rejects(operation, { statusCode, code });

function successfulRemoval(t, before, after) {
  let removed = false;
  return setup(t, {
    find: async () => removed ? after : before,
    write: async () => { removed = true; return after; },
  });
}

describe('Participant removal edge cases (Issue 5.2)', () => {
  it('rejects invalid subscription IDs before accessing or writing the repository', async (t) => {
    const { find, write } = setup(t);
    await expectError(() => remove(memberId, ownerId, 'not-an-id'), 400, 'VALIDATION_ERROR');
    assert.equal(find.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('returns 404 when the subscription does not exist', async (t) => {
    const { write, dispatch } = setup(t, { find: async () => null });
    await expectError(() => remove(memberId), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(write.mock.callCount(), 0);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('rejects blank and URL-encoded whitespace identifiers without writing', async (t) => {
    const { write } = setup(t);
    for (const identifier of [undefined, null, '', '   ', '%20%20']) {
      await expectError(() => remove(identifier), 400, 'VALIDATION_ERROR');
    }
    assert.equal(write.mock.callCount(), 0);
  });

  it('returns 404 for an unknown user ID or email without modifying participants', async (t) => {
    const { write, dispatch } = setup(t);
    for (const id of [outsiderId, 'missing@example.com', '%not-an-escape']) {
      await expectError(() => remove(id), 404, 'RESOURCE_NOT_FOUND');
    }
    assert.equal(write.mock.callCount(), 0);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('returns 404 when a personal subscription contains no participant entry', async (t) => {
    const { write } = setup(t, { find: async () => subscription([]) });
    await expectError(() => remove(memberId), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(write.mock.callCount(), 0);
  });

  it('forbids the owner from removing themselves by ID or normalized email', async (t) => {
    const { write, dispatch } = setup(t);
    for (const identifier of [ownerId, ' OWNER@EXAMPLE.COM ']) {
      await expectError(() => remove(identifier), 422, 'OWNER_CANNOT_LEAVE');
    }
    assert.equal(write.mock.callCount(), 0);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('rejects removal of any other participant by a member, a Pending user or an outsider', async (t) => {
    const { write, dispatch } = setup(t);
    for (const [caller, id] of [
      [memberId, ownerId], [memberId, otherId], [memberId, pendingId],
      [pendingId, 'guest+watchdog@example.com'], [outsiderId, memberId],
    ]) {
      await expectError(() => remove(id, caller), 403, 'FORBIDDEN');
    }
    assert.equal(write.mock.callCount(), 0);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('removes a registered participant by normalized email using their actual user ID', async (t) => {
    const before = subscription();
    const after = subscription(before.participants.filter((p) => p.userId !== memberId));
    const { write, dispatch } = successfulRemoval(t, before, after);
    const result = await remove(' MEMBER%40EXAMPLE.COM ');
    assert.deepEqual(write.mock.calls[0].arguments, [
      subscriptionId,
      { userId: memberId },
      {},
      { status: { $ne: 'Canceled' } },
    ]);
    assert.equal(result.acceptedParticipantsCount, 2);
    assert.equal(result.personalShare, 50);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [50, 50, 0, 0]);
    assert.equal(result.participants.find((p) => p.userId === otherId).paymentStatus, 'Paid');
    assert.deepEqual(result.participants.find((p) => p.userId === otherId).paidAt, paidAt);
    assert.equal(dispatch.mock.callCount(), 1);
    assert.equal(dispatch.mock.calls[0].arguments[0].userId, memberId);
    assert.equal(dispatch.mock.calls[0].arguments[0].type, 'SharedUpdate');
  });

  it('removes a URL-encoded unregistered email without notifying unrelated users', async (t) => {
    const before = subscription();
    const after = subscription(before.participants.filter((p) => p.userId !== null));
    const { write, dispatch, email } = successfulRemoval(t, before, after);
    const result = await remove('GUEST%2BWATCHDOG%40EXAMPLE.COM');
    assert.deepEqual(write.mock.calls[0].arguments, [
      subscriptionId,
      { email: 'guest+watchdog@example.com' },
      {},
      { status: { $ne: 'Canceled' } },
    ]);
    assert.equal(result.acceptedParticipantsCount, 3);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [33.34, 33.33, 33.33, 0]);
    assert.equal(dispatch.mock.callCount(), 0);
    assert.equal(email.mock.callCount(), 0);
  });

  it('permits an accepted member to leave by their own normalized email', async (t) => {
    const before = subscription();
    const after = subscription(before.participants.filter((p) => p.userId !== memberId));
    const { write, dispatch } = successfulRemoval(t, before, after);
    const result = await remove('MEMBER@EXAMPLE.COM', memberId);
    assert.deepEqual(write.mock.calls[0].arguments, [
      subscriptionId,
      { userId: memberId },
      {},
      { status: { $ne: 'Canceled' } },
    ]);
    assert.equal(result.personalShare, 0);
    assert.equal(result.acceptedParticipantsCount, 2);
    assert.equal(result.participants.some((p) => p.userId === memberId), false);
    assert.equal(dispatch.mock.callCount(), 2);
    assert.deepEqual(
      dispatch.mock.calls.map((call) => call.arguments[0].userId).sort(),
      [ownerId, otherId].sort()
    );
    for (const call of dispatch.mock.calls) {
      assert.equal(call.arguments[0].type, 'SharedUpdate');
      assert.equal(call.arguments[0].title, 'Participant left subscription');
    }
  });

  it('keeps the entire cost with the owner after the only accepted member is removed', async (t) => {
    const before = subscription([ownerEntry(), memberEntry(), pendingEntry()]);
    const after = subscription([ownerEntry(), pendingEntry()]);
    successfulRemoval(t, before, after);
    const result = await remove(memberId);
    assert.equal(result.acceptedParticipantsCount, 1);
    assert.equal(result.personalShare, 100);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [100, 0]);
  });

  it('propagates a repository removal failure without sending notifications', async (t) => {
    const failure = new Error('Database removal failed');
    const { dispatch } = setup(t, { write: async () => { throw failure; } });
    await assert.rejects(() => remove(memberId), (error) => error === failure);
    assert.equal(dispatch.mock.callCount(), 0);
  });
});
