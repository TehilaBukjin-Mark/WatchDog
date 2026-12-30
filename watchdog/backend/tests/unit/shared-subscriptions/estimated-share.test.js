const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateCostSplit,
  calculateEstimatedSplit,
  buildSharedInviteContent,
} = require('../../../src/modules/shared-subscriptions/shared-subscription.service');
const {
  formatSubscriptionResponse,
} = require('../../../src/modules/subscriptions/subscription.service');
const { localizeNotification } = require('../../../src/utils/notification-localization');

const ownerId = '674f1a2b3c4d5e6f7a8b9c01';
const pendingId = '674f1a2b3c4d5e6f7a8b9c02';

const owner = (overrides = {}) => ({
  userId: ownerId,
  email: 'owner@example.com',
  invitationStatus: 'Accepted',
  isOwner: true,
  paymentStatus: 'Unpaid',
  ...overrides,
});

const pending = (overrides = {}) => ({
  userId: pendingId,
  email: 'pending@example.com',
  invitationStatus: 'Pending',
  isOwner: false,
  paymentStatus: 'Unpaid',
  ...overrides,
});

describe('Pending invitation estimated share', () => {
  it('estimates an equal split while active shares stay with accepted participants', () => {
    const participants = [owner(), pending()];
    const active = calculateCostSplit(332.07, participants);
    const estimated = calculateEstimatedSplit(332.07, participants);

    assert.equal(active[0].shareAmount, 332.07);
    assert.equal(active[1].shareAmount, 0);
    assert.equal(estimated[0].estimatedShareAmount, 166.04);
    assert.equal(estimated[1].estimatedShareAmount, 166.03);
  });

  it('splits 80 across one owner and three pending invitees, excluding declined participants', () => {
    const participants = [
      owner(),
      pending({ userId: 'member-1', email: 'one@example.com' }),
      pending({ userId: 'member-2', email: 'two@example.com' }),
      pending({ userId: 'member-3', email: 'three@example.com' }),
      pending({
        userId: 'declined',
        email: 'declined@example.com',
        invitationStatus: 'Declined',
      }),
    ];

    const estimated = calculateEstimatedSplit(80, participants);

    assert.deepEqual(
      estimated.map((participant) => participant.estimatedShareAmount),
      [20, 20, 20, 20, 0]
    );
  });

  it('exposes projected share without changing personal share or monthly totals', () => {
    const subscription = {
      _id: '674f1a2b3c4d5e6f7a8b9c11',
      ownerUserId: ownerId,
      name: 'Microsoft 365 Family',
      category: 'Software',
      price: 332.07,
      currency: 'ILS',
      frequency: 'monthly',
      installmentsCount: 1,
      originalBillingDate: '2026-12-01T00:00:00.000Z',
      nextBillingDate: '2027-01-01T00:00:00.000Z',
      status: 'Active',
      offer: null,
      participants: [owner(), pending()],
    };
    const now = new Date('2026-12-15T00:00:00.000Z');
    const invitee = formatSubscriptionResponse(subscription, pendingId, now);
    const ownerView = formatSubscriptionResponse(subscription, ownerId, now);
    const pendingParticipant = invitee.participants.find(
      (participant) => participant.invitationStatus === 'Pending'
    );

    assert.equal(invitee.personalShare, 0);
    assert.equal(invitee.projectedShare, 166.03);
    assert.equal(invitee.estimatedParticipantsCount, 2);
    assert.equal(pendingParticipant.shareAmount, 0);
    assert.equal(pendingParticipant.estimatedShareAmount, 166.03);
    assert.equal(invitee.currentMonthExpectedILS, 0);

    assert.equal(ownerView.personalShare, 332.07);
    assert.equal(ownerView.projectedShare, null);
    assert.equal(ownerView.participants[0].shareAmount, 332.07);
    assert.equal(ownerView.participants[0].estimatedShareAmount, undefined);
  });

  it('builds an invitation message with the plan total and equal-split note', () => {
    const content = buildSharedInviteContent({
      name: 'Microsoft 365 Family',
      price: 332.07,
      currency: 'ILS',
      status: 'Active',
      offer: null,
    });

    assert.equal(content.formattedTotal, 'ILS 332.07');
    assert.equal(
      content.message,
      'You have been invited to join the shared subscription Microsoft 365 Family (total ILS 332.07, split equally among participants).'
    );
    assert.doesNotMatch(content.message, /166/);
  });

  it('localizes the new invitation text and keeps the older format', () => {
    const updated = localizeNotification({
      type: 'SharedInvite',
      title: 'Shared subscription invitation',
      message: 'You have been invited to join the shared subscription Netflix (total ILS 332.07, split equally among participants).',
    }, 'he');
    const older = localizeNotification({
      type: 'SharedInvite',
      title: 'Shared subscription invitation',
      message: 'You have been invited to join the shared subscription Netflix.',
    }, 'he');

    assert.equal(updated.title, 'הזמנה למנוי משותף');
    assert.equal(
      updated.message,
      'קיבלת הזמנה להצטרף למנוי המשותף Netflix (סה"כ ILS 332.07, מתחלק שווה בשווה בין המשתתפים).'
    );
    assert.equal(
      older.message,
      'קיבלת הזמנה להצטרף למנוי המשותף Netflix.'
    );
  });
});
