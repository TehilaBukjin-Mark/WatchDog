const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateCostSplit,
} = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

describe('calculateCostSplit (Unit Tests)', () => {
  it('splits evenly among registered Accepted participants and sets Pending to 0', () => {
    const participants = [
      { userId: 'u1', email: 'owner@test.com', isOwner: true, invitationStatus: 'Accepted' },
      { userId: 'u2', email: 'dana@test.com', isOwner: false, invitationStatus: 'Accepted' },
      { userId: 'u3', email: 'pending@test.com', isOwner: false, invitationStatus: 'Pending' },
      { userId: null, email: 'guest@test.com', isOwner: false, invitationStatus: 'Pending' },
    ];

    const result = calculateCostSplit(60, participants);

    assert.equal(result[0].shareAmount, 30);
    assert.equal(result[1].shareAmount, 30);
    assert.equal(result[2].shareAmount, 0);
    assert.equal(result[3].shareAmount, 0);
  });

  it('rounds down for members and assigns the penny remainder to the Owner (100 / 3)', () => {
    const participants = [
      { userId: 'u1', email: 'owner@test.com', isOwner: true, invitationStatus: 'Accepted' },
      { userId: 'u2', email: 'm1@test.com', isOwner: false, invitationStatus: 'Accepted' },
      { userId: 'u3', email: 'm2@test.com', isOwner: false, invitationStatus: 'Accepted' },
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 33.34);
    assert.equal(result[1].shareAmount, 33.33);
    assert.equal(result[2].shareAmount, 33.33);
  });

  it('returns 0 shareAmount for all participants when active price is 0 (Trial)', () => {
    const participants = [
      { userId: 'u1', email: 'owner@test.com', isOwner: true, invitationStatus: 'Accepted' },
      { userId: 'u2', email: 'm1@test.com', isOwner: false, invitationStatus: 'Accepted' },
    ];

    const result = calculateCostSplit(0, participants);

    assert.equal(result[0].shareAmount, 0);
    assert.equal(result[1].shareAmount, 0);
  });
});


const repository = require('../../../src/repositories/subscription.repository');

const {
  removeParticipant,
  respondToInvitation,
  updatePaymentStatus,
} = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

describe('Shared subscription null handling', () => {
  const subscriptionId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  const memberId = '507f1f77bcf86cd799439013';

  const createSubscription = (status = 'Accepted') => ({
    _id: subscriptionId,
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
        invitationStatus: status,
      },
    ],
  });

  const expectNotFound = async (operation) => {
    await assert.rejects(operation, (error) => {
      assert.equal(error.code, 'RESOURCE_NOT_FOUND');
      return true;
    });
  };

  it('handles null when removing a participant', async (t) => {
    t.mock.method(repository, 'findSubscriptionById',
      async () => createSubscription());

    t.mock.method(repository, 'removeParticipant',
      async () => null);

    await expectNotFound(() =>
      removeParticipant(subscriptionId, ownerId, memberId)
    );
  });

  it('handles subscription deletion after participant removal', async (t) => {
    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0 ? createSubscription() : null);

    t.mock.method(repository, 'removeParticipant',
      async () => createSubscription());

    await expectNotFound(() =>
      removeParticipant(subscriptionId, ownerId, memberId)
    );
  });

  it('handles null when accepting an invitation', async (t) => {
    t.mock.method(repository, 'findSubscriptionById',
      async () => createSubscription('Pending'));

    t.mock.method(repository, 'updateParticipant',
      async () => null);

    await expectNotFound(() =>
      respondToInvitation(subscriptionId, memberId, 'accept')
    );
  });

  it('handles subscription deletion after invitation acceptance', async (t) => {
    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0
        ? createSubscription('Pending')
        : null);

    t.mock.method(repository, 'updateParticipant',
      async () => createSubscription());

    await expectNotFound(() =>
      respondToInvitation(subscriptionId, memberId, 'accept')
    );
  });

  it('rejects payment updates for owner-only subscriptions', async (t) => {
    const subscription = createSubscription();
    subscription.participants = [subscription.participants[0]];

    t.mock.method(repository, 'findSubscriptionById',
      async () => subscription);

    const update = t.mock.method(repository, 'updateParticipant',
      async () => null);

    await assert.rejects(
      () => updatePaymentStatus(subscriptionId, ownerId, 'Paid'),
      (error) => {
        assert.equal(error.code, 'BUSINESS_RULE_VIOLATION');
        return true;
      }
    );

    assert.equal(update.mock.callCount(), 0);
  });

  it('rejects owner payment updates in shared subscriptions', async (t) => {
    const subscription = createSubscription();

    t.mock.method(repository, 'findSubscriptionById',
      async () => subscription);

    const update = t.mock.method(repository, 'updateParticipant',
      async () => null);

    for (const status of ['Paid', 'Unpaid']) {
      await assert.rejects(
        () => updatePaymentStatus(subscriptionId, ownerId, status),
        (error) => {
          assert.equal(error.code, 'BUSINESS_RULE_VIOLATION');
          return true;
        }
      );
    }

    assert.equal(update.mock.callCount(), 0);
  });

  it('rejects payment updates when the member is removed concurrently', async (t) => {
    const subscription = createSubscription();
    const ownerOnly = {
      ...subscription,
      participants: [subscription.participants[0]],
    };

    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0 ? subscription : ownerOnly);

    const update = t.mock.method(repository, 'updateParticipant',
      async () => null);

    await expectNotFound(() =>
      updatePaymentStatus(subscriptionId, memberId, 'Paid')
    );

    assert.equal(update.mock.callCount(), 1);
    assert.equal(reads, 2);
  });

  it('handles null when updating payment status', async (t) => {
    t.mock.method(repository, 'findSubscriptionById',
      async () => createSubscription());

    t.mock.method(repository, 'updateParticipant',
      async () => null);

    await expectNotFound(() =>
      updatePaymentStatus(subscriptionId, memberId, 'Paid')
    );
  });

  it('handles subscription deletion after payment update', async (t) => {
    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0 ? createSubscription() : null);

    t.mock.method(repository, 'updateParticipant',
      async () => createSubscription());

    await expectNotFound(() =>
      updatePaymentStatus(subscriptionId, memberId, 'Paid')
    );
  });

  it('handles participant removal after payment update', async (t) => {
    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById', async () => {
      const subscription = createSubscription();

      if (reads++ > 0) {
        subscription.participants = subscription.participants.filter(
          (p) => p.userId !== memberId
        );
      }

      return subscription;
    });

    t.mock.method(repository, 'updateParticipant',
      async () => createSubscription());

    await expectNotFound(() =>
      updatePaymentStatus(subscriptionId, memberId, 'Paid')
    );
  });
});


describe('Shared Subscription Notification Integration', () => {
  const notificationService = require(
    '../../../src/modules/notifications/notification.service'
  );

  const userRepository = require(
    '../../../src/repositories/user.repository'
  );

  const subscriptionService = require(
    '../../../src/modules/subscriptions/subscription.service'
  );

  const { addParticipants } = require(
    '../../../src/modules/shared-subscriptions/shared-subscription.service'
  );

  const subscriptionId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  const memberId = '507f1f77bcf86cd799439013';
  const pendingId = '507f1f77bcf86cd799439014';

  const createSubscription = () => ({
    _id: subscriptionId,
    ownerUserId: ownerId,
    name: 'Netflix',
    price: 60,
    currency: 'ILS',
    frequency: 'monthly',
    status: 'Active',
    participants: [
      {
        userId: ownerId,
        email: 'owner@test.com',
        invitationStatus: 'Accepted',
        paymentStatus: 'Unpaid',
      },
      {
        userId: memberId,
        email: 'member@test.com',
        invitationStatus: 'Accepted',
        paymentStatus: 'Unpaid',
      },
      {
        userId: pendingId,
        email: 'pending@test.com',
        invitationStatus: 'Pending',
        paymentStatus: 'Unpaid',
      },
    ],
  });

  const mockDispatch = (t) =>
    t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

  it('notifies only newly invited participants', async (t) => {
    const subscription = createSubscription();
    const newMemberId = '507f1f77bcf86cd799439015';
    const dispatch = mockDispatch(t);

    t.mock.method(repository, 'findSubscriptionById',
      async () => subscription);

    t.mock.method(userRepository, 'findUserById',
      async () => ({
        _id: ownerId,
        email: 'owner@test.com',
      }));

    t.mock.method(userRepository, 'findUserByEmail',
      async () => ({ _id: newMemberId }));

    t.mock.method(repository, 'addParticipants',
      async (id, participants) => ({
        ...subscription,
        participants: [
          ...subscription.participants,
          ...participants,
        ],
      }));

    await addParticipants(
      subscriptionId,
      ownerId,
      ['new@test.com']
    );

    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, newMemberId);
    assert.equal(notification.type, 'SharedInvite');
    assert.equal(notification.relatedEntityId, subscriptionId);
  });

  it('notifies a participant removed by the owner', async (t) => {
    const subscription = createSubscription();
    const dispatch = mockDispatch(t);

    const updated = {
      ...subscription,
      participants: subscription.participants.filter(
        p => p.userId !== memberId
      ),
    };

    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0 ? subscription : updated);

    t.mock.method(repository, 'removeParticipant',
      async () => updated);

    t.mock.method(subscriptionService,
      'formatSubscriptionResponse', () => updated);

    await removeParticipant(subscriptionId, ownerId, memberId);

    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, memberId);
    assert.equal(notification.type, 'SharedUpdate');
  });

  it('notifies the owner instead of the member who leaves', async (t) => {
    const subscription = createSubscription();
    const dispatch = mockDispatch(t);

    const updated = {
      ...subscription,
      participants: subscription.participants.filter(
        p => p.userId !== memberId
      ),
    };

    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0 ? subscription : updated);

    t.mock.method(repository, 'removeParticipant',
      async () => updated);

    t.mock.method(subscriptionService,
      'formatSubscriptionResponse', () => updated);

    await removeParticipant(subscriptionId, memberId, memberId);

    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, ownerId);
    assert.equal(notification.type, 'SharedUpdate');
    assert.equal(notification.title, 'Participant left subscription');
  });

  it('notifies accepted participants after a payment change', async (t) => {
    const subscription = createSubscription();
    const dispatch = mockDispatch(t);

    const updated = {
      ...subscription,
      participants: subscription.participants.map(p =>
        p.userId === memberId
          ? { ...p, paymentStatus: 'Paid' }
          : p
      ),
    };

    let reads = 0;

    t.mock.method(repository, 'findSubscriptionById',
      async () => reads++ === 0 ? subscription : updated);

    t.mock.method(repository, 'updateParticipant',
      async () => updated);

    await updatePaymentStatus(subscriptionId, memberId, 'Paid');

    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, ownerId);
    assert.equal(notification.type, 'SharedUpdate');
  });

  it('does not notify when payment status is unchanged', async (t) => {
    const subscription = createSubscription();
    const dispatch = mockDispatch(t);

    t.mock.method(repository, 'findSubscriptionById',
      async () => subscription);

    const update = t.mock.method(repository, 'updateParticipant',
      async () => null);

    const result = await updatePaymentStatus(
      subscriptionId, memberId, 'Unpaid'
    );

    assert.equal(result.participant.paymentStatus, 'Unpaid');
    assert.equal(update.mock.callCount(), 1);
    assert.deepEqual(update.mock.calls[0].arguments[3], {
      paymentStatus: { $ne: 'Unpaid' },
      invitationStatus: 'Accepted',
    });
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('does not notify when the database update fails', async (t) => {
    const subscription = createSubscription();
    const dispatch = mockDispatch(t);

    t.mock.method(repository, 'findSubscriptionById',
      async () => subscription);

    t.mock.method(repository, 'updateParticipant',
      async () => {
        throw new Error('Database failure');
      });

    await assert.rejects(
      () => updatePaymentStatus(subscriptionId, memberId, 'Paid'),
      /Database failure/
    );

    assert.equal(dispatch.mock.callCount(), 0);
  });
});

describe('Invitation validation', () => {
  const repository = require(
    '../../../src/repositories/subscription.repository'
  );
  const userRepository = require(
    '../../../src/repositories/user.repository'
  );
  const notificationService = require(
    '../../../src/modules/notifications/notification.service'
  );
  const { addParticipants } = require(
    '../../../src/modules/shared-subscriptions/shared-subscription.service'
  );

  const subscriptionId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  const memberId = '507f1f77bcf86cd799439013';

  const cases = [
    {
      name: 'rejects self-invitation',
      emails: ['owner@test.com'],
      code: 'SELF_INVITATION_NOT_ALLOWED',
      status: 400,
    },
    {
      name: 'rejects normalized self-invitation',
      emails: ['  OWNER@TEST.COM  '],
      code: 'SELF_INVITATION_NOT_ALLOWED',
      status: 400,
    },
    {
      name: 'rejects duplicate participants',
      emails: ['member@test.com'],
      code: 'PARTICIPANT_ALREADY_EXISTS',
      status: 409,
    },
    {
      name: 'rejects an entire batch containing self-invitation',
      emails: ['new@test.com', 'owner@test.com'],
      code: 'SELF_INVITATION_NOT_ALLOWED',
      status: 400,
    },
  ];

  for (const testCase of cases) {
    it(testCase.name, async (t) => {
      t.mock.method(repository, 'findSubscriptionById',
        async () => ({
          _id: subscriptionId,
          ownerUserId: ownerId,
          name: 'Netflix',
          status: 'Active',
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
          ],
        }));

      t.mock.method(userRepository, 'findUserById',
        async () => ({
          _id: ownerId,
          email: 'owner@test.com',
        }));

      const lookup = t.mock.method(
        userRepository, 'findUserByEmail', async () => null
      );

      const write = t.mock.method(
        repository, 'addParticipants', async () => null
      );

      const dispatch = t.mock.method(
        notificationService, 'dispatchNotification',
        async () => ({})
      );

      await assert.rejects(
        () => addParticipants(
          subscriptionId, ownerId, testCase.emails
        ),
        (error) => {
          assert.equal(error.code, testCase.code);
          assert.equal(
            error.statusCode ?? error.status,
            testCase.status
          );
          return true;
        }
      );

      assert.equal(lookup.mock.callCount(), 0);
      assert.equal(write.mock.callCount(), 0);
      assert.equal(dispatch.mock.callCount(), 0);
    });
  }
});
