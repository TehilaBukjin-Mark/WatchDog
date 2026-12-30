const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const emailService = require(
  '../../../src/services-shared/email.service'
);

const notificationService = require(
  '../../../src/modules/notifications/notification.service'
);

const { notifyParticipantsSafely } = require(
  '../../../src/services-shared/shared-notification.service'
);

const subscriptionId = '507f1f77bcf86cd799439011';
const ownerId = '507f1f77bcf86cd799439012';
const memberId = '507f1f77bcf86cd799439013';
const secondMemberId = '507f1f77bcf86cd799439014';

const pendingMember = {
  userId: memberId,
  email: 'member@example.com',
  invitationStatus: 'Pending',
};

const acceptedMember = {
  userId: secondMemberId,
  email: 'second@example.com',
  invitationStatus: 'Accepted',
};

const baseOptions = {
  subscriptionId,
  type: 'SharedInvite',
  title: 'Shared invitation',
  message: 'You have been invited',
  excludedUserIds: [ownerId],
  invitationStatuses: ['Pending'],
  eventTimestamp: 1733216000000,
};

describe('Shared Notification Service', () => {
  it('dispatches an invitation with the correct payload', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [pendingMember],
    });

    assert.equal(mock.mock.callCount(), 1);

    assert.deepEqual(mock.mock.calls[0].arguments[0], {
      userId: memberId,
      type: 'SharedInvite',
      title: baseOptions.title,
      message: baseOptions.message,
      relatedEntityId: subscriptionId,
      relatedEntityType: 'Subscription',
      dedupKey:
        `invite:${subscriptionId}:member@example.com:1733216000000`,
    });
  });

  it('excludes the subscription owner', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [
        {
          userId: ownerId,
          email: 'owner@example.com',
          invitationStatus: 'Accepted',
        },
      ],
      invitationStatuses: ['Pending', 'Accepted'],
    });

    assert.equal(mock.mock.callCount(), 0);
  });

  it('sends a registration email to unregistered participants', async (t) => {
    const notificationMock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    const emailMock = t.mock.method(
      emailService,
      'sendEmail',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      subscriptionName: 'Microsoft 365 Family',
      formattedTotal: 'ILS 332.07',
      participants: [
        {
          userId: null,
          email: 'unknown@example.com',
          invitationStatus: 'Pending',
        },
      ],
    });

    assert.equal(notificationMock.mock.callCount(), 0);
    assert.equal(emailMock.mock.callCount(), 1);

    assert.equal(
      emailMock.mock.calls[0].arguments[0].to,
      'unknown@example.com'
    );

    const env = require('../../../src/config/env');
    const registrationUrl =
      `${env.clientUrl.replace(/\/+$/, '')}/register`;
    const emailText = emailMock.mock.calls[0].arguments[0].text;

    assert.ok(emailText.includes(registrationUrl));
    assert.ok(emailText.includes('Microsoft 365 Family'));
    assert.ok(emailText.includes('ILS 332.07'));
    assert.ok(emailText.includes('split equally among participants'));
    assert.equal(emailText.includes('166'), false);
  });

  it('filters participants by invitation status', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [pendingMember, acceptedMember],
    });

    assert.equal(mock.mock.callCount(), 1);
    assert.equal(
      mock.mock.calls[0].arguments[0].userId,
      memberId
    );
  });

  it('prevents duplicate recipients in the same dispatch', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [pendingMember, { ...pendingMember }],
    });

    assert.equal(mock.mock.callCount(), 1);
  });

  it('supports populated user IDs', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [
        {
          ...pendingMember,
          userId: { _id: memberId },
        },
      ],
    });

    assert.equal(mock.mock.callCount(), 1);
    assert.equal(
      mock.mock.calls[0].arguments[0].userId,
      memberId
    );
  });

  it('dispatches SharedUpdate without a dedupKey', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      type: 'SharedUpdate',
      participants: [pendingMember, acceptedMember],
      invitationStatuses: ['Pending', 'Accepted'],
    });

    assert.equal(mock.mock.callCount(), 2);

    for (const call of mock.mock.calls) {
      const payload = call.arguments[0];

      assert.equal(payload.type, 'SharedUpdate');
      assert.equal(Object.hasOwn(payload, 'dedupKey'), false);
    }
  });

  it('continues dispatching when one notification fails', async (t) => {
    const error = new Error('Notification database failure');

    const logMock = t.mock.method(
      console,
      'error',
      () => {}
    );

    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async ({ userId }) => {
        if (userId === memberId) {
          throw error;
        }

        return {};
      }
    );

    await assert.doesNotReject(() =>
      notifyParticipantsSafely({
        ...baseOptions,
        type: 'SharedUpdate',
        participants: [pendingMember, acceptedMember],
        invitationStatuses: ['Pending', 'Accepted'],
      })
    );

    assert.equal(mock.mock.callCount(), 2);
    assert.equal(logMock.mock.callCount(), 1);

    assert.equal(
      mock.mock.calls[1].arguments[0].userId,
      secondMemberId
    );
  });

  it('does not dispatch when there are no participants', async (t) => {
    const mock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [],
    });

    assert.equal(mock.mock.callCount(), 0);
  });
});
describe('Shared Notification Edge Cases', () => {
  const unregisteredMember = {
    userId: null,
    email: 'unknown@example.com',
    invitationStatus: 'Pending',
  };

  it('prevents duplicate registration emails', async (t) => {
    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [
        unregisteredMember,
        {
          ...unregisteredMember,
          email: ' UNKNOWN@example.com ',
        },
      ],
    });

    assert.equal(emailMock.mock.callCount(), 1);
    assert.equal(
      emailMock.mock.calls[0].arguments[0].to,
      'unknown@example.com'
    );
  });

  it('continues dispatching after registration email failure', async (t) => {
    const emailMock = t.mock.method(
      emailService,
      'sendEmail',
      async () => {
        throw new Error('SMTP failure');
      }
    );

    const notificationMock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    const logMock = t.mock.method(console, 'error', () => {});

    await assert.doesNotReject(() =>
      notifyParticipantsSafely({
        ...baseOptions,
        participants: [unregisteredMember, pendingMember],
      })
    );

    assert.equal(emailMock.mock.callCount(), 1);
    assert.equal(notificationMock.mock.callCount(), 1);
    assert.equal(logMock.mock.callCount(), 1);
  });

  it('does not email unregistered participants on SharedUpdate', async (t) => {
    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    const notificationMock = t.mock.method(
      notificationService,
      'dispatchNotification',
      async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      type: 'SharedUpdate',
      participants: [unregisteredMember],
    });

    assert.equal(emailMock.mock.callCount(), 0);
    assert.equal(notificationMock.mock.callCount(), 0);
  });

  it('respects invitation status filters for unregistered participants', async (t) => {
    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    await notifyParticipantsSafely({
      ...baseOptions,
      participants: [unregisteredMember],
      invitationStatuses: ['Accepted'],
    });

    assert.equal(emailMock.mock.callCount(), 0);
  });
});
