const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const repository = require('../../../src/repositories/subscription.repository');
const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');

const subscriptionId = '674f1a2b3c4d5e6f7a8b9101';
const ownerId = '674f1a2b3c4d5e6f7a8b9102';
const memberId = '674f1a2b3c4d5e6f7a8b9103';
const pendingId = '674f1a2b3c4d5e6f7a8b9104';
const outsiderId = '674f1a2b3c4d5e6f7a8b9105';

const operations = [
  ['get', (id, userId) => subscriptionService.getSubscriptionById(id, userId)],
  ['update', (id, userId) => subscriptionService.updateSubscription(id, userId, { name: 'Changed Name' })],
  ['cancel', (id, userId) => subscriptionService.cancelSubscription(id, userId)],
  ['delete', (id, userId) => subscriptionService.deleteSubscription(id, userId)],
];

const makeSub = (overrides = {}) => ({
  _id: subscriptionId,
  ownerUserId: ownerId,
  name: 'Shared Subscription',
  category: 'Software',
  price: 60,
  currency: 'ILS',
  frequency: 'monthly',
  installmentsCount: 1,
  status: 'Active',
  originalBillingDate: new Date('2026-01-01T00:00:00.000Z'),
  nextBillingDate: new Date('2027-01-01T00:00:00.000Z'),
  offer: null,
  participants: [
    { userId: ownerId, email: 'owner@example.com', invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
    { userId: memberId, email: 'member@example.com', invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
    { userId: pendingId, email: 'pending@example.com', invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
  ],
  ...overrides,
});

const mockWrites = (t) => {
  const update = t.mock.method(repository, 'updateSubscriptionById', async () => {
    throw new Error('Unexpected subscription update');
  });
  const remove = t.mock.method(repository, 'deleteSubscriptionById', async () => {
    throw new Error('Unexpected subscription deletion');
  });
  return () => {
    assert.equal(update.mock.callCount(), 0);
    assert.equal(remove.mock.callCount(), 0);
  };
};

describe('Subscription permissions and resource errors (Issue 5.1)', () => {
  for (const [name, operation] of operations) {
    it(`${name} rejects a malformed subscription ID before looking it up`, async (t) => {
      const lookup = t.mock.method(repository, 'findSubscriptionById', async () => null);
      const assertNoWrites = mockWrites(t);

      await assert.rejects(
        operation('not-an-object-id', ownerId),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
      assert.equal(lookup.mock.callCount(), 0);
      assertNoWrites();
    });

    it(`${name} returns 404 for a valid but nonexistent subscription ID`, async (t) => {
      const lookup = t.mock.method(repository, 'findSubscriptionById', async () => null);
      const assertNoWrites = mockWrites(t);

      await assert.rejects(
        operation(subscriptionId, ownerId),
        { statusCode: 404, code: 'RESOURCE_NOT_FOUND' }
      );
      assert.deepEqual(lookup.mock.calls[0].arguments, [subscriptionId]);
      assertNoWrites();
    });
  }

  it('rejects a read by a user who is neither the owner nor a participant', async (t) => {
    t.mock.method(repository, 'findSubscriptionById', async () => makeSub());

    await assert.rejects(
      subscriptionService.getSubscriptionById(subscriptionId, outsiderId),
      { statusCode: 403, code: 'FORBIDDEN' }
    );
  });

  // Update permissions are covered by the notification suite in subscription.test.js.
  for (const [name, operation] of operations.slice(2)) {
    it(`${name} rejects accepted members, pending members and outsiders without writing`, async (t) => {
      t.mock.method(repository, 'findSubscriptionById', async () => makeSub());
      const assertNoWrites = mockWrites(t);

      for (const userId of [memberId, pendingId, outsiderId]) {
        await assert.rejects(
          operation(subscriptionId, userId),
          { statusCode: 403, code: 'NOT_SUBSCRIPTION_OWNER' }
        );
      }
      assertNoWrites();
    });
  }

  it('rejects editing a canceled subscription even when requested by its owner', async (t) => {
    t.mock.method(repository, 'findSubscriptionById', async () => makeSub({ status: 'Canceled' }));
    const assertNoWrites = mockWrites(t);

    await assert.rejects(
      subscriptionService.updateSubscription(subscriptionId, ownerId, { name: 'Changed Name' }),
      { statusCode: 400, code: 'BUSINESS_RULE_VIOLATION' }
    );
    assertNoWrites();
  });

  it('rejects canceling a canceled subscription without changing its original cancellation date', async (t) => {
    const canceledAt = new Date('2026-12-01T00:00:00.000Z');
    t.mock.method(repository, 'findSubscriptionById', async () => makeSub({ status: 'Canceled', canceledAt }));
    const assertNoWrites = mockWrites(t);

    await assert.rejects(
      subscriptionService.cancelSubscription(subscriptionId, ownerId),
      { statusCode: 400, code: 'BUSINESS_RULE_VIOLATION' }
    );
    assertNoWrites();
  });
});
