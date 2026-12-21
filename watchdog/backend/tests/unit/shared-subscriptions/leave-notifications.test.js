const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const repository = require(
  '../../../src/repositories/subscription.repository'
);
const notificationService = require(
  '../../../src/modules/notifications/notification.service'
);
const subscriptionService = require(
  '../../../src/modules/subscriptions/subscription.service'
);
const { removeParticipant } = require(
  '../../../src/modules/shared-subscriptions/shared-subscription.service'
);

describe('Shared subscription leave notifications', () => {
  const subscriptionId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  const leavingId = '507f1f77bcf86cd799439013';
  const memberId = '507f1f77bcf86cd799439014';
  const pendingId = '507f1f77bcf86cd799439015';

  function setup(t, leavingStatus = 'Accepted') {
    let removed = false;

    const snapshot = () => ({
      _id: subscriptionId,
      name: 'Netflix',
      ownerUserId: ownerId,
      participants: [
        {
          userId: ownerId,
          email: 'owner@test.com',
          invitationStatus: 'Accepted',
        },
        {
          userId: memberId,
          email: 'member@test.com',
          invitationStatus: 'Accepted',
        },
        {
          userId: pendingId,
          email: 'pending@test.com',
          invitationStatus: 'Pending',
        },
        ...(removed ? [] : [{
          userId: { _id: leavingId, name: 'Maya' },
          email: 'maya@test.com',
          invitationStatus: leavingStatus,
        }]),
      ],
    });

    t.mock.method(
      repository,
      'findSubscriptionById',
      async () => snapshot()
    );

    const remove = t.mock.method(
      repository,
      'removeParticipant',
      async (id, identifier) => {
        assert.equal(id, subscriptionId);
        assert.equal(identifier.userId, leavingId);

        if (removed) return null;

        removed = true;
        return snapshot();
      }
    );

    t.mock.method(
      subscriptionService,
      'formatSubscriptionResponse',
      (subscription) => subscription
    );

    const dispatch = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    return { remove, dispatch };
  }

  it('notifies only remaining accepted participants', async (t) => {
    const { dispatch } = setup(t);

    await removeParticipant(
      subscriptionId, leavingId, leavingId
    );

    assert.equal(dispatch.mock.callCount(), 2);

    const notifications = dispatch.mock.calls.map(
      (call) => call.arguments[0]
    );

    assert.deepEqual(
      notifications.map((n) => n.userId).sort(),
      [ownerId, memberId].sort()
    );

    for (const notification of notifications) {
      assert.equal(notification.type, 'SharedUpdate');
      assert.equal(notification.relatedEntityId, subscriptionId);
      assert.equal(notification.relatedEntityType, 'Subscription');
      assert.equal(
        notification.title,
        'Participant left subscription'
      );
      assert.match(notification.message, /Maya/);
      assert.match(notification.message, /Netflix/);
      assert.match(notification.message, /recalculated/);
    }
  });

  it('does not send leave notifications for pending participants', async (t) => {
    const { dispatch } = setup(t, 'Pending');

    await removeParticipant(
      subscriptionId, leavingId, leavingId
    );

    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('does not notify when removal fails', async (t) => {
    const { remove, dispatch } = setup(t);

    remove.mock.mockImplementation(async () => null);

    await assert.rejects(
      () => removeParticipant(
        subscriptionId, leavingId, leavingId
      )
    );

    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('preserves owner-initiated removal notifications', async (t) => {
    const { dispatch } = setup(t);

    await removeParticipant(
      subscriptionId, ownerId, leavingId
    );

    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, leavingId);
    assert.equal(
      notification.title,
      'Removed from shared subscription'
    );
  });

  it('does not duplicate notifications for concurrent leave requests', async (t) => {
    const { dispatch } = setup(t);

    const results = await Promise.allSettled([
      removeParticipant(subscriptionId, leavingId, leavingId),
      removeParticipant(subscriptionId, leavingId, leavingId),
    ]);

    assert.equal(
      results.filter((r) => r.status === 'fulfilled').length,
      1
    );

    assert.equal(dispatch.mock.callCount(), 2);
  });
});