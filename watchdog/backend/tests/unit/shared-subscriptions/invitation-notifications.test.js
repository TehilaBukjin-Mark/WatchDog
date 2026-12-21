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
const { respondToInvitation } = require(
  '../../../src/modules/shared-subscriptions/shared-subscription.service'
);

describe('Invitation response notifications', () => {
  const subscriptionId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  const memberId = '507f1f77bcf86cd799439013';

  function setup(t) {
    let status = 'Pending';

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
        ...(status === null ? [] : [{
          userId: { _id: memberId, name: 'Dana' },
          email: 'member@test.com',
          invitationStatus: status,
        }]),
      ],
    });

    t.mock.method(repository, 'findSubscriptionById',
      async () => snapshot());

    const update = t.mock.method(
      repository,
      'updateParticipant',
      async (id, identifier, fields, expected) => {
        assert.equal(id, subscriptionId);
        assert.equal(identifier.userId, memberId);
        assert.equal(expected.invitationStatus, 'Pending');

        if (status !== expected.invitationStatus) return null;

        status = fields.invitationStatus;
        return snapshot();
      }
    );

    const remove = t.mock.method(
      repository,
      'removeParticipant',
      async (id, identifier, expected) => {
        assert.equal(id, subscriptionId);
        assert.equal(identifier.userId, memberId);
        assert.equal(expected.invitationStatus, 'Pending');

        if (status !== expected.invitationStatus) return null;

        status = null;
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

    return { update, remove, dispatch };
  }

  function assertNotification(dispatch, action) {
    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, ownerId);
    assert.equal(notification.type, 'SharedUpdate');
    assert.equal(notification.relatedEntityId, subscriptionId);
    assert.equal(notification.relatedEntityType, 'Subscription');
    assert.equal(
      notification.title,
      action === 'accept'
        ? 'Invitation accepted'
        : 'Invitation declined'
    );
    assert.match(notification.message, /Dana/);
    assert.match(notification.message, /Netflix/);
  }

  for (const action of ['accept', 'decline']) {
    it(`notifies only the owner after ${action}`, async (t) => {
      const { dispatch } = setup(t);

      await respondToInvitation(subscriptionId, memberId, action);

      assertNotification(dispatch, action);
    });

    it(`does not notify after a failed ${action}`, async (t) => {
      const { update, remove, dispatch } = setup(t);

      const operation = action === 'accept' ? update : remove;
      operation.mock.mockImplementation(async () => null);

      await assert.rejects(
        () => respondToInvitation(subscriptionId, memberId, action)
      );

      assert.equal(dispatch.mock.callCount(), 0);
    });
  }

  it('notifies only once for concurrent accept requests', async (t) => {
    const { dispatch } = setup(t);

    const results = await Promise.allSettled([
      respondToInvitation(subscriptionId, memberId, 'accept'),
      respondToInvitation(subscriptionId, memberId, 'accept'),
    ]);

    assert.equal(
      results.filter((result) => result.status === 'fulfilled').length,
      1
    );

    assertNotification(dispatch, 'accept');
  });

  it('notifies only once for concurrent accept and decline', async (t) => {
    const { dispatch } = setup(t);

    const actions = ['accept', 'decline'];

    const results = await Promise.allSettled(
      actions.map((action) =>
        respondToInvitation(subscriptionId, memberId, action)
      )
    );

    assert.equal(
      results.filter((result) => result.status === 'fulfilled').length,
      1
    );

    const winner = results.findIndex(
      (result) => result.status === 'fulfilled'
    );

    assertNotification(dispatch, actions[winner]);
  });
});
