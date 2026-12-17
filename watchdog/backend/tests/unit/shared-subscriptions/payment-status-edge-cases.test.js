const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const repository = require('../../../src/repositories/subscription.repository');
const notificationService = require('../../../src/modules/notifications/notification.service');
const emailService = require('../../../src/services-shared/email.service');
const { updatePaymentStatus } = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

const subscriptionId = '507f1f77bcf86cd799439011';
const ownerId = '507f1f77bcf86cd799439012';
const memberId = '507f1f77bcf86cd799439013';
const pendingId = '507f1f77bcf86cd799439014';
const outsiderId = '507f1f77bcf86cd799439015';
const oldPaidAt = new Date('2026-12-01T08:00:00.000Z');
const participant = (userId, email, invitationStatus = 'Accepted', overrides = {}) => ({
  userId, email, invitationStatus, paymentStatus: 'Unpaid', paidAt: null, ...overrides,
});
const subscription = (overrides = {}) => ({
  _id: subscriptionId, ownerUserId: ownerId, price: 100, currency: 'ILS',
  frequency: 'monthly', status: 'Active',
  participants: [
    participant(ownerId, 'owner@example.com', 'Accepted', { paymentStatus: 'Paid', paidAt: oldPaidAt }),
    participant(memberId, 'member@example.com'),
    participant(pendingId, 'pending@example.com', 'Pending'),
    participant(null, 'guest@example.com', 'Pending'),
  ],
  ...overrides,
});

function setup(t, options = {}) {
  t.mock.method(notificationService, 'dispatchNotification', async () => ({}));
  t.mock.method(emailService, 'sendEmail', async () => ({}));
  const find = t.mock.method(repository, 'findSubscriptionById',
    options.find || (async () => subscription()));
  const write = t.mock.method(repository, 'updateParticipant',
    options.write || (async () => { throw new Error('Unexpected payment write'); }));
  return { find, write };
}
const pay = (status, userId = memberId, id = subscriptionId) =>
  updatePaymentStatus(id, userId, status);
const expectError = (operation, statusCode, code) =>
  assert.rejects(operation, { statusCode, code });

describe('Payment status edge cases (Issue 5.2)', () => {
  it('rejects an invalid subscription ID before repository access', async (t) => {
    const { find, write } = setup(t);
    await expectError(() => pay('Paid', memberId, 'invalid'), 400, 'VALIDATION_ERROR');
    assert.equal(find.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects every unsupported payment status before repository access', async (t) => {
    const { find, write } = setup(t);
    for (const status of [undefined, null, '', 'paid', 'unpaid', 'Pending', true, 0]) {
      await expectError(() => pay(status), 400, 'VALIDATION_ERROR');
    }
    assert.equal(find.mock.callCount(), 0);
    assert.equal(write.mock.callCount(), 0);
  });

  it('returns 404 when the subscription does not exist', async (t) => {
    const { write } = setup(t, { find: async () => null });
    await expectError(() => pay('Paid'), 404, 'RESOURCE_NOT_FOUND');
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects both Paid and Unpaid for a Pending participant without writing', async (t) => {
    const { write } = setup(t);
    for (const status of ['Paid', 'Unpaid']) {
      await expectError(() => pay(status, pendingId), 403, 'NOT_PARTICIPANT');
    }
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects both payment states for an outsider without writing', async (t) => {
    const { write } = setup(t);
    for (const status of ['Paid', 'Unpaid']) {
      await expectError(() => pay(status, outsiderId), 403, 'NOT_PARTICIPANT');
    }
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects payment updates when a caller has no registered participant entry', async (t) => {
    const { write } = setup(t, {
      find: async () => subscription({
        participants: [participant(null, 'member@example.com', 'Pending')],
      }),
    });
    await expectError(() => pay('Paid'), 403, 'NOT_PARTICIPANT');
    assert.equal(write.mock.callCount(), 0);
  });

  it('rejects participant payment changes for an unshared personal subscription', async (t) => {
    const { write } = setup(t, { find: async () => subscription({ participants: [] }) });
    await expectError(() => pay('Paid', ownerId), 403, 'NOT_PARTICIPANT');
    assert.equal(write.mock.callCount(), 0);
  });

  it('writes only the authenticated participant payment and a valid paidAt timestamp', async (t) => {
    const original = subscription();
    const persisted = subscription();
    let applied = false;
    const { write } = setup(t, {
      find: async () => applied ? persisted : original,
      write: async (_id, _identifier, fields) => {
        Object.assign(persisted.participants[1], fields);
        applied = true;
        return persisted;
      },
    });
    const start = Date.now();
    const result = await pay('Paid');
    const finish = Date.now();
    assert.equal(write.mock.callCount(), 1);
    const [id, identifier, fields] = write.mock.calls[0].arguments;
    assert.equal(id, subscriptionId);
    assert.equal(identifier.userId, memberId);
    assert.deepEqual(Object.keys(fields).sort(), ['paidAt', 'paymentStatus']);
    assert.equal(fields.paymentStatus, 'Paid');
    assert.ok(fields.paidAt instanceof Date);
    assert.ok(fields.paidAt.getTime() >= start && fields.paidAt.getTime() <= finish);
    assert.deepEqual(result, {
      subscriptionId,
      participant: { userId: memberId, email: 'member@example.com', paymentStatus: 'Paid', paidAt: fields.paidAt },
    });
    assert.deepEqual(persisted.participants[0], original.participants[0]);
    assert.deepEqual(persisted.participants.slice(2), original.participants.slice(2));
  });

  it('allows the shared owner to mark their own payment Unpaid and clears paidAt', async (t) => {
    const original = subscription();
    const persisted = subscription();
    let applied = false;
    const { write } = setup(t, {
      find: async () => applied ? persisted : original,
      write: async (_id, _identifier, fields) => {
        Object.assign(persisted.participants[0], fields);
        applied = true;
        return persisted;
      },
    });
    const result = await pay('Unpaid', ownerId);
    assert.equal(write.mock.callCount(), 1);
    assert.equal(write.mock.calls[0].arguments[1].userId, ownerId);
    assert.deepEqual(write.mock.calls[0].arguments[2], { paymentStatus: 'Unpaid', paidAt: null });
    assert.equal(result.participant.userId, ownerId);
    assert.equal(result.participant.paymentStatus, 'Unpaid');
    assert.equal(result.participant.paidAt, null);
    assert.deepEqual(persisted.participants.slice(1), original.participants.slice(1));
  });

  it('propagates unexpected repository payment errors instead of reporting success', async (t) => {
    const failure = new Error('Database write failed');
    setup(t, { write: async () => { throw failure; } });
    await assert.rejects(() => pay('Paid'), (error) => error === failure);
  });
});
