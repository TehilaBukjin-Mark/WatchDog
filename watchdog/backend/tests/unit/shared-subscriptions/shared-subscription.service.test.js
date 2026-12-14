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

