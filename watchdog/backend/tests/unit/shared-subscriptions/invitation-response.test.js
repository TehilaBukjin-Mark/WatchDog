const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const repository = require('../../../src/repositories/subscription.repository');
const notificationService = require('../../../src/modules/notifications/notification.service');
const emailService = require('../../../src/services-shared/email.service');
const { respondToInvitation } = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

const subscriptionId = '507f1f77bcf86cd799439011';
const ownerId = '507f1f77bcf86cd799439012';
const memberId = '507f1f77bcf86cd799439013';
const otherId = '507f1f77bcf86cd799439014';
const outsiderId = '507f1f77bcf86cd799439015';
const now = new Date('2026-12-10T00:00:00.000Z');
const participant = (userId, email, invitationStatus = 'Pending') => ({
  userId, email, invitationStatus, paymentStatus: 'Unpaid', paidAt: null,
});
const ownerEntry = () => participant(ownerId, 'owner@example.com', 'Accepted');
const pendingMember = () => participant(memberId, 'member@example.com');
const acceptedOther = () => participant(otherId, 'other@example.com', 'Accepted');
const guest = () => participant(null, 'guest@example.com');
const subscription = (participants = [ownerEntry(), pendingMember(), acceptedOther(), guest()]) => ({
  _id: subscriptionId, ownerUserId: ownerId, name: 'Shared subscription',
  category: 'Other', price: 100, currency: 'ILS', frequency: 'monthly',
  status: 'Active', installmentsCount: 1,
  originalBillingDate: new Date('2026-01-01T00:00:00.000Z'),
  nextBillingDate: new Date('2027-01-01T00:00:00.000Z'),
  participants,
});

function setup(t, options = {}) {
  t.mock.method(notificationService, 'dispatchNotification', async () => ({}));
  t.mock.method(emailService, 'sendEmail', async () => ({}));
  const unexpected = async () => { throw new Error('Unexpected participant write'); };
  const find = t.mock.method(repository, 'findSubscriptionById',
    options.find || (async () => subscription()));
  const update = t.mock.method(repository, 'updateParticipant', options.update || unexpected);
  const remove = t.mock.method(repository, 'removeParticipant', options.remove || unexpected);
  return { find, update, remove };
}

const respond = (action, caller = memberId, id = subscriptionId) =>
  respondToInvitation(id, caller, action, now);
const expectError = (operation, statusCode, code) =>
  assert.rejects(operation, { statusCode, code });

describe('Invitation response edge cases (Issue 5.2)', () => {
  it('rejects an invalid subscription ID before repository access', async (t) => {
    const { find, update, remove } = setup(t);
    await expectError(() => respond('accept', memberId, 'invalid'), 400, 'VALIDATION_ERROR');
    assert.equal(find.mock.callCount(), 0);
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('rejects unsupported invitation actions before repository access', async (t) => {
    const { find, update, remove } = setup(t);
    for (const action of [null, undefined, '', 'Accept', 'remove', 1]) {
      await expectError(() => respond(action), 400, 'VALIDATION_ERROR');
    }
    assert.equal(find.mock.callCount(), 0);
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('returns 404 for an invitation to a nonexistent subscription', async (t) => {
    const { update, remove } = setup(t, { find: async () => null });
    for (const action of ['accept', 'decline']) {
      await expectError(() => respond(action), 404, 'RESOURCE_NOT_FOUND');
    }
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('does not allow an outsider to accept or decline any invitation', async (t) => {
    const { update, remove } = setup(t);
    for (const action of ['accept', 'decline']) {
      await expectError(() => respond(action, outsiderId), 403, 'NOT_PARTICIPANT');
    }
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('does not allow a registered user to respond on behalf of an unlinked guest', async (t) => {
    const { update, remove } = setup(t, {
      find: async () => subscription([ownerEntry(), participant(null, 'member@example.com')]),
    });
    await expectError(() => respond('accept'), 403, 'NOT_PARTICIPANT');
    await expectError(() => respond('decline'), 403, 'NOT_PARTICIPANT');
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('prevents the owner from declining with 422 OWNER_CANNOT_LEAVE', async (t) => {
    const { update, remove } = setup(t);
    await expectError(() => respond('decline', ownerId), 422, 'OWNER_CANNOT_LEAVE');
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('rejects both invitation actions for an already accepted member', async (t) => {
    const { update, remove } = setup(t);
    for (const action of ['accept', 'decline']) {
      await expectError(() => respond(action, otherId), 400, 'BUSINESS_RULE_VIOLATION');
    }
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('returns 403 when the subscription has no invitation entries', async (t) => {
    const { update, remove } = setup(t, { find: async () => subscription([]) });
    await expectError(() => respond('accept'), 403, 'NOT_PARTICIPANT');
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  });

  it('accepts only the caller and recomputes shares from the persisted participant list', async (t) => {
    const before = subscription();
    const after = subscription([
      ownerEntry(), participant(memberId, 'member@example.com', 'Accepted'), acceptedOther(), guest(),
    ]);
    let reads = 0;
    const { update, remove } = setup(t, {
      find: async () => ++reads === 1 ? before : after,
      update: async () => after,
    });
    const result = await respond('accept');
    assert.equal(update.mock.callCount(), 1);
    const [id, identifier, fields, expectedFields, subscriptionFilter] = update.mock.calls[0].arguments;
    assert.equal(id, subscriptionId);
    assert.deepEqual(identifier, { userId: memberId });
    assert.deepEqual(fields, { invitationStatus: 'Accepted' });
    assert.deepEqual(expectedFields, { invitationStatus: 'Pending' });
    assert.deepEqual(subscriptionFilter, { status: { $ne: 'Canceled' } });
    assert.equal(remove.mock.callCount(), 0);
    assert.equal(result.acceptedParticipantsCount, 3);
    assert.equal(result.personalShare, 33.33);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [33.34, 33.33, 33.33, 0]);
    assert.equal(result.participants[1].paymentStatus, 'Unpaid');
    assert.equal(before.participants[1].invitationStatus, 'Pending');
  });

  it('declines by removing only the caller and returns the remaining participants with recalculated shares', async (t) => {
    const before = subscription();
    const other = { ...acceptedOther(), paymentStatus: 'Paid', paidAt: new Date('2026-12-09T00:00:00.000Z') };
    before.participants[2] = other;
    const after = subscription([ownerEntry(), other, guest()]);
    let removed = false;
    const { update, remove } = setup(t, {
      find: async () => removed ? after : before,
      remove: async () => { removed = true; return after; },
    });
    const result = await respond('decline');
    assert.equal(remove.mock.callCount(), 1);
    assert.deepEqual(remove.mock.calls[0].arguments, [
      subscriptionId,
      { userId: memberId },
      { invitationStatus: 'Pending' },
      { status: { $ne: 'Canceled' } },
    ]);
    assert.equal(update.mock.callCount(), 0);
    assert.equal(result.personalShare, 0);
    assert.equal(result.acceptedParticipantsCount, 2);
    assert.deepEqual(result.participants.map((p) => p.userId), [ownerId, otherId, null]);
    assert.deepEqual(result.participants.map((p) => p.shareAmount), [50, 50, 0]);
    assert.equal(result.participants[1].paymentStatus, 'Paid');
    assert.deepEqual(result.participants[1].paidAt, other.paidAt);
  });

  it('returns 400 when another request accepts the invitation before this conditional update', async (t) => {
    const accepted = subscription([
      ownerEntry(), participant(memberId, 'member@example.com', 'Accepted'), acceptedOther(),
    ]);
    let reads = 0;
    const { update } = setup(t, {
      find: async () => ++reads === 1 ? subscription() : accepted,
      update: async () => null,
    });
    await expectError(() => respond('accept'), 400, 'BUSINESS_RULE_VIOLATION');
    assert.equal(update.mock.callCount(), 1);
  });

  it('rejects decline when acceptance wins before the removal service reads the subscription', async (t) => {
    const accepted = subscription([
      ownerEntry(), participant(memberId, 'member@example.com', 'Accepted'), acceptedOther(),
    ]);
    let reads = 0;
    const { remove } = setup(t, {
      find: async () => ++reads === 1 ? subscription() : accepted,
    });
    await expectError(() => respond('decline'), 400, 'BUSINESS_RULE_VIOLATION');
    assert.equal(remove.mock.callCount(), 0);
  });

  it('rejects decline when acceptance wins between the removal read and conditional write', async (t) => {
    const accepted = subscription([
      ownerEntry(), participant(memberId, 'member@example.com', 'Accepted'), acceptedOther(),
    ]);
    let reads = 0;
    const { remove } = setup(t, {
      find: async () => ++reads <= 2 ? subscription() : accepted,
      remove: async () => null,
    });
    await expectError(() => respond('decline'), 400, 'BUSINESS_RULE_VIOLATION');
    assert.equal(remove.mock.callCount(), 1);
    assert.deepEqual(remove.mock.calls[0].arguments, [
      subscriptionId,
      { userId: memberId },
      { invitationStatus: 'Pending' },
      { status: { $ne: 'Canceled' } },
    ]);
  });

});
