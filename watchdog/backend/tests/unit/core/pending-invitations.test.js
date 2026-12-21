const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcryptjs');

const userRepository = require('../../../src/repositories/user.repository');
const subscriptionRepository = require('../../../src/repositories/subscription.repository');
const notificationService = require('../../../src/modules/notifications/notification.service');
const { authService } = require('../../../src/modules/auth/auth.service');

const userId = '674f1a2b3c4d5e6f7a8b9c01';
const otherUserId = '674f1a2b3c4d5e6f7a8b9c02';
const email = 'pending@example.com';

const register = () => authService.register({
  name: 'New User',
  email: ' PENDING@EXAMPLE.COM ',
  password: 'Password123!',
});

const makeSubscription = (id, name) => ({
  _id: id,
  name,
  participants: [
    { userId, email, invitationStatus: 'Pending' },
    {
      userId: otherUserId,
      email: 'other@example.com',
      invitationStatus: 'Pending',
    },
  ],
});

const setup = (t, subscriptions = []) => {
  t.mock.method(userRepository, 'findUserByEmail', async () => null);
  t.mock.method(bcrypt, 'hash', async () => 'mock-password-hash');

  t.mock.method(userRepository, 'createUser', async () => ({
    _id: userId,
    name: 'New User',
    email,
  }));

  const link = t.mock.method(
    subscriptionRepository,
    'linkPendingInvitationsByEmail',
    async () => subscriptions.length
  );

  const find = t.mock.method(
    subscriptionRepository,
    'findPendingInvitationsByUserId',
    async () => subscriptions
  );

  const dispatch = t.mock.method(
    notificationService,
    'dispatchNotification',
    async () => ({})
  );

  return { link, find, dispatch };
};

describe('Pending invitations after registration', () => {
  it('does not create notifications without pending invitations', async (t) => {
    const { link, find, dispatch } = setup(t);

    const result = await register();

    assert.ok(result.token);
    assert.deepEqual(link.mock.calls[0].arguments, [email, userId]);
    assert.deepEqual(find.mock.calls[0].arguments, [userId]);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('notifies only the newly registered participant', async (t) => {
    const subscription = makeSubscription(
      '674f1a2b3c4d5e6f7a8b9c11',
      'Netflix'
    );

    const { dispatch } = setup(t, [subscription]);

    await register();

    assert.equal(dispatch.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, userId);
    assert.equal(notification.type, 'SharedInvite');
    assert.equal(notification.relatedEntityId, subscription._id);
    assert.equal(notification.relatedEntityType, 'Subscription');
    assert.equal(notification.title, 'Shared subscription invitation');
    assert.match(notification.message, /Netflix/);
    assert.equal(subscription.participants[0].invitationStatus, 'Pending');
  });

  it('creates one notification per pending subscription', async (t) => {
    const subscriptions = [
      makeSubscription('674f1a2b3c4d5e6f7a8b9c11', 'Netflix'),
      makeSubscription('674f1a2b3c4d5e6f7a8b9c12', 'Spotify'),
    ];

    const { dispatch } = setup(t, subscriptions);

    await register();

    assert.equal(dispatch.mock.callCount(), 2);

    const notifications = dispatch.mock.calls.map(
      (call) => call.arguments[0]
    );

    assert.ok(notifications.every((n) => n.userId === userId));
    assert.notEqual(notifications[0].dedupKey, notifications[1].dedupKey);
  });

  it('uses a stable registration-specific deduplication key', async (t) => {
    const subscription = makeSubscription(
      '674f1a2b3c4d5e6f7a8b9c11',
      'Netflix'
    );

    const { dispatch } = setup(t, [subscription]);

    await register();

    assert.equal(
      dispatch.mock.calls[0].arguments[0].dedupKey,
      `invite:${subscription._id}:${email}:registration:${userId}`
    );
  });

  it('does not notify an already accepted participant', async (t) => {
    const subscription = makeSubscription(
      '674f1a2b3c4d5e6f7a8b9c11',
      'Netflix'
    );

    subscription.participants[0].invitationStatus = 'Accepted';

    const { dispatch } = setup(t, [subscription]);

    await register();

    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('allows registration when invitation linking fails', async (t) => {
    const { link, find, dispatch } = setup(t);

    link.mock.mockImplementation(async () => {
      throw new Error('Temporary database failure');
    });

    t.mock.method(console, 'error', () => {});

    const result = await register();

    assert.ok(result.token);
    assert.equal(find.mock.callCount(), 0);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('continues processing invitations after a notification failure', async (t) => {
    const subscriptions = [
      makeSubscription('674f1a2b3c4d5e6f7a8b9c11', 'Netflix'),
      makeSubscription('674f1a2b3c4d5e6f7a8b9c12', 'Spotify'),
    ];

    const { dispatch } = setup(t, subscriptions);

    dispatch.mock.mockImplementationOnce(async () => {
      throw new Error('Notification creation failed');
    });

    t.mock.method(console, 'error', () => {});

    const result = await register();

    assert.ok(result.token);
    assert.equal(dispatch.mock.callCount(), 2);
  });
});