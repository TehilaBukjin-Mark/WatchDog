const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateNextBillingDate,
  getActiveBillingTerms,
  calculateCurrentMonthExpectedILS,
  validateInstallmentsRule,
} = require('../../../src/modules/subscriptions/subscription.service');
const { convertToILS, getUsdToIlsRate } = require('../../../src/utils/currency');

describe('Subscriptions Helpers - Unit Tests (Issue 3.1)', () => {
  describe('calculateNextBillingDate', () => {
    it('clamps Jan 31 monthly billing to Feb 28 in non-leap year and restores 31 in March', () => {
      const jan31 = new Date('2026-01-31T00:00:00.000Z');
      const febBilling = calculateNextBillingDate(jan31, 'monthly', jan31);
      assert.equal(febBilling.toISOString(), '2026-02-28T00:00:00.000Z');

      const marBilling = calculateNextBillingDate(jan31, 'monthly', febBilling);
      assert.equal(marBilling.toISOString(), '2026-03-31T00:00:00.000Z');
    });

    it('clamps Jan 31 monthly billing to Feb 29 in leap year (2024)', () => {
      const jan31 = new Date('2024-01-31T00:00:00.000Z');
      const febBilling = calculateNextBillingDate(jan31, 'monthly', jan31);
      assert.equal(febBilling.toISOString(), '2024-02-29T00:00:00.000Z');
    });

    it('clamps Feb 29 yearly billing to Feb 28 in non-leap year', () => {
      const leapAnchor = new Date('2024-02-29T00:00:00.000Z');
      const nextYear = calculateNextBillingDate(leapAnchor, 'yearly', leapAnchor);
      assert.equal(nextYear.toISOString(), '2025-02-28T00:00:00.000Z');
    });

    it('advances daily, weekly and biennial frequencies accurately', () => {
      const anchor = new Date('2026-05-10T00:00:00.000Z');
      assert.equal(
        calculateNextBillingDate(anchor, 'daily', anchor).toISOString(),
        '2026-05-11T00:00:00.000Z'
      );
      assert.equal(
        calculateNextBillingDate(anchor, 'weekly', anchor).toISOString(),
        '2026-05-17T00:00:00.000Z'
      );
      assert.equal(
        calculateNextBillingDate(anchor, 'biennial', anchor).toISOString(),
        '2028-05-10T00:00:00.000Z'
      );
    });
  });

  describe('getActiveBillingTerms', () => {
    it('returns regular terms before Trial starts, price 0 during Trial, and regular terms after Trial ends', () => {
      const sub = {
        price: 49.9,
        currency: 'ILS',
        frequency: 'monthly',
        status: 'Trial',
        offer: {
          type: 'freeTrial',
          startDate: new Date('2026-12-05T00:00:00.000Z'),
          endDate: new Date('2026-12-15T00:00:00.000Z'),
          price: 0,
        },
      };

      // Before offer start date -> regular terms
      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-01T00:00:00.000Z')),
        { price: 49.9, currency: 'ILS', frequency: 'monthly' }
      );

      // During offer period -> price 0
      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-10T00:00:00.000Z')),
        { price: 0, currency: 'ILS', frequency: 'monthly' }
      );

      // After offer end date -> regular terms
      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-20T00:00:00.000Z')),
        { price: 49.9, currency: 'ILS', frequency: 'monthly' }
      );
    });

    it('returns regular terms before Introductory offer starts, intro terms during offer, and regular terms after', () => {
      const sub = {
        price: 20,
        currency: 'USD',
        frequency: 'yearly',
        status: 'Introductory',
        offer: {
          type: 'introductoryPrice',
          startDate: new Date('2026-12-05T00:00:00.000Z'),
          endDate: new Date('2027-03-01T00:00:00.000Z'),
          price: 5,
          currency: 'USD',
          frequency: 'monthly',
        },
      };

      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-01T00:00:00.000Z')),
        { price: 20, currency: 'USD', frequency: 'yearly' }
      );

      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-10T00:00:00.000Z')),
        { price: 5, currency: 'USD', frequency: 'monthly' }
      );

      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2027-03-05T00:00:00.000Z')),
        { price: 20, currency: 'USD', frequency: 'yearly' }
      );
    });
  });

  describe('calculateCurrentMonthExpectedILS & validateInstallmentsRule', () => {
    it('calculates regular expense when stored status is still Trial after offer endDate (regression)', () => {
      const expiredTrialSub = {
        price: 49.9,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        status: 'Trial',
        originalBillingDate: new Date('2026-11-01T00:00:00.000Z'),
        nextBillingDate: new Date('2026-12-15T00:00:00.000Z'),
        offer: {
          type: 'freeTrial',
          startDate: new Date('2026-11-01T00:00:00.000Z'),
          endDate: new Date('2026-11-15T00:00:00.000Z'),
          price: 0,
        },
      };

      const now = new Date('2026-12-13T00:00:00.000Z');
      const activeTerms = getActiveBillingTerms(expiredTrialSub, now);
      const expected = calculateCurrentMonthExpectedILS(
        expiredTrialSub,
        activeTerms,
        49.9,
        now
      );

      assert.equal(expected, 49.9);
    });

    it('excludes subscriptions starting in a future month from current month expected expenses (regression)', () => {
      const futureSub = {
        price: 60,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        status: 'Active',
        originalBillingDate: new Date('2027-01-10T00:00:00.000Z'),
        nextBillingDate: new Date('2027-01-10T00:00:00.000Z'),
        offer: null,
      };

      const now = new Date('2026-12-13T00:00:00.000Z');
      const activeTerms = getActiveBillingTerms(futureSub, now);
      const expected = calculateCurrentMonthExpectedILS(
        futureSub,
        activeTerms,
        60,
        now
      );

      assert.equal(expected, 0);
    });

    it('enforces yearly installments within 1..12 and rejects installments > 12', () => {
      assert.doesNotThrow(() => validateInstallmentsRule('yearly', 12));
      assert.doesNotThrow(() => validateInstallmentsRule('yearly', 6));
      assert.throws(
        () => validateInstallmentsRule('yearly', 13),
        (err) => err.code === 'VALIDATION_ERROR'
      );
      assert.throws(
        () => validateInstallmentsRule('monthly', 3),
        (err) => err.code === 'VALIDATION_ERROR'
      );
    });
  });

  describe('currency helper', () => {
    it('converts USD to ILS using configured rate and keeps ILS unchanged', () => {
      assert.equal(convertToILS(50, 'ILS'), 50);
      assert.equal(convertToILS(10, 'USD', 3.65), 36.5);
      assert.ok(getUsdToIlsRate() > 0);
    });
  });
});
describe('Subscription Notification Integration', () => {
  const { subscriptionService } = require(
    '../../../src/modules/subscriptions/subscription.service'
  );

  const repository = require(
    '../../../src/repositories/subscription.repository'
  );

  const userRepository = require(
    '../../../src/repositories/user.repository'
  );

  const notificationService = require(
    '../../../src/modules/notifications/notification.service'
  );

  const emailService = require(
    '../../../src/services-shared/email.service'
  );

  const subscriptionId = '507f1f77bcf86cd799439011';
  const ownerId = '507f1f77bcf86cd799439012';
  const memberId = '507f1f77bcf86cd799439013';
  const pendingId = '507f1f77bcf86cd799439014';
  const outsiderId = '507f1f77bcf86cd799439015';

  const now = new Date('2026-12-14T00:00:00.000Z');

  const payload = {
    name: 'Netflix',
    category: 'Streaming',
    price: 60,
    currency: 'ILS',
    frequency: 'monthly',
    installmentsCount: 1,
    originalBillingDate: '2026-12-01',
  };

  const createFixture = () => ({
    ...payload,
    _id: subscriptionId,
    ownerUserId: ownerId,
    originalBillingDate: new Date('2026-12-01'),
    nextBillingDate: new Date('2027-01-01'),
    status: 'Active',
    offer: null,
    canceledAt: null,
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
      {
        userId: null,
        email: 'guest@test.com',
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

  const mockCreation = (t) => {
    let created;

    t.mock.method(userRepository, 'findUserById',
      async () => ({
        _id: ownerId,
        email: 'owner@test.com',
      }));

    t.mock.method(userRepository, 'findUserByEmail',
      async (email) =>
        email === 'member@test.com'
          ? { _id: memberId }
          : null);

    t.mock.method(repository, 'createSubscription',
      async (data) => {
        created = { ...data, _id: subscriptionId };
        return created;
      });

    t.mock.method(repository, 'findSubscriptionById',
      async () => created);
  };

  const mockUpdate = (t, initial = createFixture()) => {
    let current = initial;

    t.mock.method(repository, 'findSubscriptionById',
      async () => current);

    return t.mock.method(
      repository,
      'updateSubscriptionById',
      async (id, data) => {
        current = { ...current, ...data };
        return current;
      }
    );
  };

  it('sends invitations when creating a shared subscription', async (t) => {
    mockCreation(t);

    const dispatch = mockDispatch(t);

    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    await subscriptionService.createSubscription(
      ownerId,
      {
        ...payload,
        participantEmails: [
          'owner@test.com',
          'member@test.com',
          'guest@test.com',
          ' MEMBER@test.com ',
        ],
      },
      now
    );

    assert.equal(dispatch.mock.callCount(), 1);
    assert.equal(emailMock.mock.callCount(), 1);

    const notification = dispatch.mock.calls[0].arguments[0];

    assert.equal(notification.userId, memberId);
    assert.equal(notification.type, 'SharedInvite');
    assert.equal(notification.relatedEntityId, subscriptionId);

    assert.equal(
      emailMock.mock.calls[0].arguments[0].to,
      'guest@test.com'
    );
  });

  it('does not send notifications for a personal subscription', async (t) => {
    mockCreation(t);

    const dispatch = mockDispatch(t);

    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    await subscriptionService.createSubscription(
      ownerId, payload, now
    );

    assert.equal(dispatch.mock.callCount(), 0);
    assert.equal(emailMock.mock.callCount(), 0);
  });

  it('notifies registered participants after subscription update', async (t) => {
    mockUpdate(t);

    const dispatch = mockDispatch(t);

    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    await subscriptionService.updateSubscription(
      subscriptionId,
      ownerId,
      { price: 80 },
      now
    );

    assert.equal(dispatch.mock.callCount(), 2);
    assert.equal(emailMock.mock.callCount(), 0);

    const notifications = dispatch.mock.calls.map(
      call => call.arguments[0]
    );

    assert.deepEqual(
      notifications.map(n => n.userId).sort(),
      [memberId, pendingId].sort()
    );

    for (const notification of notifications) {
      assert.equal(notification.type, 'SharedUpdate');
      assert.equal(notification.relatedEntityId, subscriptionId);
    }
  });

  it('notifies registered participants after cancellation', async (t) => {
    const updateMock = mockUpdate(t);
    const dispatch = mockDispatch(t);

    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    await subscriptionService.cancelSubscription(
      subscriptionId, ownerId, now
    );

    assert.equal(dispatch.mock.callCount(), 2);
    assert.equal(emailMock.mock.callCount(), 0);

    assert.deepEqual(
      updateMock.mock.calls[0].arguments[1],
      { status: 'Canceled', canceledAt: now }
    );

    const notifications = dispatch.mock.calls.map(
      call => call.arguments[0]
    );

    assert.deepEqual(
      notifications.map(n => n.userId).sort(),
      [memberId, pendingId].sort()
    );

    for (const notification of notifications) {
      assert.equal(notification.type, 'SharedUpdate');
      assert.equal(
        notification.title,
        'Shared subscription canceled'
      );
    }
  });

  it('rejects updates by accepted members, pending members and outsiders without writes or notifications', async (t) => {
    const updateMock = mockUpdate(t);
    const removeMock = t.mock.method(repository, 'deleteSubscriptionById', async () => {
      throw new Error('Unexpected subscription deletion');
    });
    const dispatch = mockDispatch(t);

    for (const userId of [memberId, pendingId, outsiderId]) {
      await assert.rejects(
        () => subscriptionService.updateSubscription(
          subscriptionId, userId, { price: 80 }, now
        ),
        { statusCode: 403, code: 'NOT_SUBSCRIPTION_OWNER' }
      );
    }

    assert.equal(updateMock.mock.callCount(), 0);
    assert.equal(removeMock.mock.callCount(), 0);
    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('does not notify when the database update fails', async (t) => {
    const dispatch = mockDispatch(t);

    t.mock.method(repository, 'findSubscriptionById',
      async () => createFixture());

    t.mock.method(repository, 'updateSubscriptionById',
      async () => {
        throw new Error('Database failure');
      });

    await assert.rejects(
      () => subscriptionService.updateSubscription(
        subscriptionId, ownerId, { price: 80 }, now
      ),
      /Database failure/
    );

    assert.equal(dispatch.mock.callCount(), 0);
  });

  it('does not notify when subscription creation fails', async (t) => {
    const dispatch = mockDispatch(t);

    const emailMock = t.mock.method(
      emailService, 'sendEmail', async () => ({})
    );

    t.mock.method(userRepository, 'findUserById',
      async () => ({
        _id: ownerId,
        email: 'owner@test.com',
      }));

    t.mock.method(userRepository, 'findUserByEmail',
      async () => ({ _id: memberId }));

    t.mock.method(repository, 'createSubscription',
      async () => {
        throw new Error('Database failure');
      });

    await assert.rejects(
      () => subscriptionService.createSubscription(
        ownerId,
        {
          ...payload,
          participantEmails: ['member@test.com'],
        },
        now
      ),
      /Database failure/
    );

    assert.equal(dispatch.mock.callCount(), 0);
    assert.equal(emailMock.mock.callCount(), 0);
  });
});
