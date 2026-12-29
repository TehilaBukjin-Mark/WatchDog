const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  getActiveBillingTerms,
  calculateMonthlyChargeBreakdown,
  validateInstallmentsRule,
  formatSubscriptionResponse,
  subscriptionService,
} = require('../../../src/modules/subscriptions/subscription.service');
const subscriptionRepository = require('../../../src/repositories/subscription.repository');

const ownerId = '674f1a2b3c4d5e6f7a8b9c01';
const memberId = '674f1a2b3c4d5e6f7a8b9c02';
const pendingId = '674f1a2b3c4d5e6f7a8b9c03';
const start = new Date('2026-11-01T00:00:00.000Z');
const end = new Date('2026-11-15T00:00:00.000Z');

const regularTerms = { price: 360, currency: 'ILS', frequency: 'yearly' };
const makeSubscription = (overrides = {}) => ({
  _id: '674f1a2b3c4d5e6f7a8b9c04',
  ownerUserId: ownerId,
  name: 'Annual subscription',
  category: 'Software',
  ...regularTerms,
  installmentsCount: 6,
  originalBillingDate: new Date('2026-11-01T00:00:00.000Z'),
  nextBillingDate: new Date('2027-11-01T00:00:00.000Z'),
  status: 'Active',
  offer: null,
  participants: [],
  ...overrides,
});

const makeOffer = (type, overrides = {}) => ({
  type,
  startDate: start,
  endDate: end,
  price: type === 'freeTrial' ? 0 : 5,
  currency: 'USD',
  frequency: 'weekly',
  ...overrides,
});

describe('Offer boundaries (Issue 5.1)', () => {
  it('returns regular billing terms for a subscription without an offer', () => {
    assert.deepEqual(
      getActiveBillingTerms(makeSubscription(), start),
      regularTerms
    );
  });

  it('uses the free trial terms starting exactly at startDate', () => {
    const sub = makeSubscription({
      status: 'Trial',
      offer: makeOffer('freeTrial'),
    });

    assert.deepEqual(
      getActiveBillingTerms(sub, new Date(start.getTime() - 1)),
      regularTerms
    );
    assert.deepEqual(
      getActiveBillingTerms(sub, start),
      { price: 0, currency: 'USD', frequency: 'weekly' }
    );
  });

  it('uses regular terms exactly at free trial endDate, even before the scheduler runs', () => {
    const sub = makeSubscription({
      status: 'Trial',
      offer: makeOffer('freeTrial'),
    });

    assert.deepEqual(
      getActiveBillingTerms(sub, new Date(end.getTime() - 1)),
      { price: 0, currency: 'USD', frequency: 'weekly' }
    );
    assert.deepEqual(getActiveBillingTerms(sub, end), regularTerms);
    assert.deepEqual(
      getActiveBillingTerms(sub, new Date(end.getTime() + 1)),
      regularTerms
    );
  });

  it('uses the introductory price and currency starting exactly at startDate', () => {
    const sub = makeSubscription({
      status: 'Introductory',
      offer: makeOffer('introductoryPrice'),
    });

    assert.deepEqual(
      getActiveBillingTerms(sub, new Date(start.getTime() - 1)),
      regularTerms
    );
    assert.deepEqual(
      getActiveBillingTerms(sub, start),
      { price: 5, currency: 'USD', frequency: 'weekly' }
    );
  });

  it('restores regular price, currency and frequency exactly at introductory endDate', () => {
    const sub = makeSubscription({
      status: 'Introductory',
      offer: makeOffer('introductoryPrice'),
    });

    assert.deepEqual(
      getActiveBillingTerms(sub, new Date(end.getTime() - 1)),
      { price: 5, currency: 'USD', frequency: 'weekly' }
    );
    assert.deepEqual(getActiveBillingTerms(sub, end), regularTerms);
    assert.deepEqual(
      getActiveBillingTerms(sub, new Date(end.getTime() + 1)),
      regularTerms
    );
  });

  it('preserves an introductory price of zero without falling back to the regular price', () => {
    const sub = makeSubscription({
      status: 'Introductory',
      offer: makeOffer('introductoryPrice', { price: 0 }),
    });

    assert.deepEqual(
      getActiveBillingTerms(sub, start),
      { price: 0, currency: 'USD', frequency: 'weekly' }
    );
  });

  it('falls back to regular currency and frequency when optional offer terms are absent', () => {
    const sub = makeSubscription({
      status: 'Introductory',
      offer: {
        type: 'introductoryPrice',
        startDate: start,
        endDate: end,
        price: 15,
      },
    });

    assert.deepEqual(
      getActiveBillingTerms(sub, start),
      { price: 15, currency: 'ILS', frequency: 'yearly' }
    );
  });
});

describe('Offer validation (Issue 5.1)', () => {
  const cases = [
    ['unsupported offer type', { type: 'unknown', durationDays: 14 }],
    ['offer supplied as an array', []],
    ['missing endDate and durationDays', { type: 'freeTrial' }],
    ['zero-day duration', { type: 'freeTrial', durationDays: 0 }],
    ['fractional duration', { type: 'freeTrial', durationDays: 1.5 }],
    ['endDate before startDate', {
      type: 'freeTrial',
      startDate: '2026-11-10T00:00:00.000Z',
      endDate: '2026-11-09T00:00:00.000Z',
    }],
    ['missing introductory price', { type: 'introductoryPrice', durationDays: 14 }],
    ['negative introductory price', { type: 'introductoryPrice', durationDays: 14, price: -1 }],
    ['unsupported offer currency', { type: 'freeTrial', durationDays: 14, currency: 'EUR' }],
    ['unsupported offer frequency', { type: 'freeTrial', durationDays: 14, frequency: 'quarterly' }],
  ];

  for (const [label, offer] of cases) {
    it(`rejects ${label} before persisting a subscription`, async (t) => {
      const persist = t.mock.method(subscriptionRepository, 'createSubscription', async () => {
        throw new Error('Invalid offer must not reach the repository');
      });

      await assert.rejects(
        subscriptionService.createSubscription(ownerId, {
          name: 'Invalid offer',
          price: 40,
          currency: 'ILS',
          frequency: 'monthly',
          originalBillingDate: start.toISOString(),
          offer,
        }, start),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
      assert.equal(persist.mock.callCount(), 0);
    });
  }
});

describe('Annual installments (Issue 5.1)', () => {
  it('rejects non-positive, fractional and non-finite installment counts', () => {
    for (const count of [0, -1, 2.5, NaN, Infinity]) {
      assert.throws(
        () => validateInstallmentsRule('yearly', count),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
    }
  });

  it('rejects installment plans on every non-yearly billing frequency', () => {
    for (const frequency of ['daily', 'weekly', 'monthly', 'biennial']) {
      assert.doesNotThrow(() => validateInstallmentsRule(frequency, 1));
      assert.throws(
        () => validateInstallmentsRule(frequency, 2),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
    }
  });

  it('charges one sixth of the annual price for six months, then pauses until renewal', () => {
    const sub = makeSubscription();
    // The six payments start in November and end in April.
    const cases = [
      ['2026-10-31', 0], ['2026-11-10', 60], ['2026-12-10', 60],
      ['2027-01-10', 60], ['2027-02-10', 60], ['2027-03-10', 60],
      ['2027-04-10', 60], ['2027-05-10', 0], ['2027-10-10', 0],
      ['2027-11-10', 60],
    ];

    for (const [day, expected] of cases) {
      assert.equal(
        calculateMonthlyChargeBreakdown(sub, sub.ownerUserId, new Date(day)).totalExpectedILS,
        expected,
        day
      );
    }
  });

  it('charges the monthly installment in all twelve months of a billing year', () => {
    const sub = makeSubscription({ installmentsCount: 12 });

    for (let offset = 0; offset < 12; offset += 1) {
      const now = new Date(Date.UTC(2026, 10 + offset, 15));
      assert.equal(calculateMonthlyChargeBreakdown(sub, sub.ownerUserId, now).totalExpectedILS, 30);
    }
  });

  it('charges the full annual amount only in the due month when installmentsCount is one', () => {
    const sub = makeSubscription({ installmentsCount: 1 });

    assert.equal(
      calculateMonthlyChargeBreakdown(sub, sub.ownerUserId, new Date('2027-10-15')).totalExpectedILS,
      0
    );
    assert.equal(
      calculateMonthlyChargeBreakdown(sub, sub.ownerUserId, new Date('2027-11-01')).totalExpectedILS,
      360
    );
  });

  it('does not count canceled annual subscriptions or subscriptions with zero personal share', () => {
    const now = new Date('2026-11-10T00:00:00.000Z');

    assert.equal(
      calculateMonthlyChargeBreakdown(makeSubscription({ status: 'Canceled' }), makeSubscription({ status: 'Canceled' }).ownerUserId, now).totalExpectedILS,
      0
    );
    assert.equal(
      calculateMonthlyChargeBreakdown({ ...makeSubscription(), price: 0 }, makeSubscription().ownerUserId, now).totalExpectedILS,
      0
    );
  });

  it('uses a monthly introductory amount without dividing it by annual installment count', () => {
    const now = new Date('2026-11-10T00:00:00.000Z');
    const sub = makeSubscription({
      installmentsCount: 12,
      status: 'Introductory',
      offer: makeOffer('introductoryPrice', {
        price: 18,
        currency: 'ILS',
        frequency: 'monthly',
      }),
    });
    const activeTerms = getActiveBillingTerms(sub, now);

    assert.equal(calculateMonthlyChargeBreakdown(sub, sub.ownerUserId, now).totalExpectedILS, 18);
  });

  it('splits the annual price among accepted members before calculating monthly installments', () => {
    const sub = makeSubscription({
      installmentsCount: 12,
      participants: [
        { userId: ownerId, email: 'owner@example.com', invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: memberId, email: 'member@example.com', invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: pendingId, email: 'pending@example.com', invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
      ],
    });
    const now = new Date('2026-11-10T00:00:00.000Z');
    const owner = formatSubscriptionResponse(sub, ownerId, now);
    const member = formatSubscriptionResponse(sub, memberId, now);
    const pending = formatSubscriptionResponse(sub, pendingId, now);

    assert.equal(owner.frequency, 'yearly');
    assert.equal(owner.installmentsCount, 12);
    assert.equal(owner.acceptedParticipantsCount, 2);
    assert.equal(owner.personalShareILS, 180);
    assert.equal(member.personalShareILS, 180);
    assert.equal(owner.currentMonthExpectedILS, 15);
    assert.equal(member.currentMonthExpectedILS, 15);
    assert.equal(pending.currentMonthExpectedILS, 0);
  });
});

describe('Installments after free trial (Issue 5.4)', () => {
    const { calculateNextInstallmentDate } =
        require('../../../src/modules/subscriptions/subscription.service');

    const sub = makeSubscription({
        price: 120,
        installmentsCount: 12,
        nextBillingDate: new Date('2027-11-15T00:00:00Z'),
        lastCompletedOffer: makeOffer('freeTrial'),
    });

    it('anchors monthly installments to the completed trial end date', () => {
        const result = calculateNextInstallmentDate(
            sub,
            new Date('2026-11-16T12:00:00Z')
        );

        assert.equal(
            result.toISOString(),
            '2026-12-15T00:00:00.000Z'
        );
    });

    it('preserves the trial billing anchor across annual renewals', () => {
        const result = calculateNextInstallmentDate(
            sub,
            new Date('2027-10-16T12:00:00Z')
        );

        assert.equal(
            result.toISOString(),
            '2027-11-15T00:00:00.000Z'
        );
    });
});

describe('Free trial billing lifecycle (Issue 5.4)', () => {
    const now = new Date('2026-11-16T12:00:00Z');

    const completedTrial = () => makeSubscription({
        frequency: 'monthly',
        installmentsCount: 1,
        price: 60,
        nextBillingDate: new Date('2026-12-15T00:00:00Z'),
        lastCompletedOffer: makeOffer('freeTrial'),
    });

    it('anchors a newly created expired trial to its end date', async (t) => {
        let stored;

        t.mock.method(subscriptionRepository, 'createSubscription', async (data) => {
            stored = { ...data, _id: makeSubscription()._id };
            return stored;
        });

        t.mock.method(subscriptionRepository, 'findSubscriptionById', async () => stored);

        await subscriptionService.createSubscription(ownerId, {
            name: 'Completed trial',
            price: 60,
            currency: 'ILS',
            frequency: 'monthly',
            originalBillingDate: start.toISOString(),
            offer: {
                type: 'freeTrial',
                startDate: start.toISOString(),
                endDate: end.toISOString(),
            },
        }, now);

        assert.equal(
            stored.nextBillingDate.toISOString(),
            '2026-12-15T00:00:00.000Z'
        );
    });

    const updateTrial = async (t, payload) => {
        let stored = completedTrial();

        t.mock.method(subscriptionRepository, 'findSubscriptionById', async () => stored);

        t.mock.method(subscriptionRepository, 'updateSubscriptionById', async (id, data) => {
            stored = { ...stored, ...data };
            return stored;
        });

        await subscriptionService.updateSubscription(
            stored._id, ownerId, payload, now
        );

        return stored;
    };

    it('preserves the billing anchor when the original date is resubmitted', async (t) => {
        const stored = await updateTrial(t, {
            price: 80,
            originalBillingDate: start.toISOString(),
            offer: null,
        });

        assert.equal(
            stored.nextBillingDate.toISOString(),
            '2026-12-15T00:00:00.000Z'
        );

        assert.ok(stored.lastCompletedOffer);
    });

    it('preserves the billing anchor when the frequency changes', async (t) => {
        const stored = await updateTrial(t, {
            frequency: 'yearly',
        });

        assert.equal(
            stored.nextBillingDate.toISOString(),
            '2027-11-15T00:00:00.000Z'
        );
    });

    it('clears the previous billing anchor when adding a new trial', async (t) => {
        const stored = await updateTrial(t, {
            offer: {
                type: 'freeTrial',
                startDate: '2026-11-16T00:00:00Z',
                endDate: '2026-11-23T00:00:00Z',
            },
        });

        assert.equal(stored.lastCompletedOffer, null);
        assert.equal(stored.status, 'Trial');
        assert.equal(
            stored.nextBillingDate.toISOString(),
            '2026-11-23T00:00:00.000Z'
        );
    });

    it('clears the previous billing anchor when adding an introductory offer', async (t) => {
        const stored = await updateTrial(t, {
            offer: {
                type: 'introductoryPrice',
                startDate: '2026-11-16T00:00:00Z',
                endDate: '2026-12-16T00:00:00Z',
                price: 20,
                currency: 'ILS',
                frequency: 'monthly',
            },
        });

        assert.equal(stored.lastCompletedOffer, null);
        assert.equal(stored.status, 'Introductory');
        assert.equal(stored.offer.price, 20);
    });

    it('restores the original billing schedule when removing an active trial', async (t) => {
        let stored = makeSubscription({
            frequency: 'monthly',
            installmentsCount: 1,
            price: 60,
            status: 'Trial',
            offer: makeOffer('freeTrial', {
                endDate: new Date('2026-11-23T00:00:00Z'),
            }),
            nextBillingDate: new Date('2026-11-23T00:00:00Z'),
        });

        t.mock.method(subscriptionRepository, 'findSubscriptionById', async () => stored);

        t.mock.method(subscriptionRepository, 'updateSubscriptionById', async (id, data) => {
            stored = { ...stored, ...data };
            return stored;
        });

        await subscriptionService.updateSubscription(
            stored._id, ownerId, { offer: null }, now
        );

        assert.equal(stored.status, 'Active');
        assert.equal(stored.offer, null);
        assert.equal(stored.lastCompletedOffer, null);
        assert.equal(
            stored.nextBillingDate.toISOString(),
            '2026-12-01T00:00:00.000Z'
        );
    });

    it('resets the billing anchor when the original date is explicitly changed', async (t) => {
        const stored = await updateTrial(t, {
            originalBillingDate: '2026-11-20T00:00:00Z',
        });

        assert.equal(
            stored.nextBillingDate.toISOString(),
            '2026-11-20T00:00:00.000Z'
        );

        assert.equal(stored.lastCompletedOffer, null);
    });
});
