const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const env = require('../../../src/config/env');
const repository = require('../../../src/repositories/subscription.repository');
const {
  subscriptionService,
  calculateMonthlyChargeBreakdown,
  getActiveBillingTerms,
} = require('../../../src/modules/subscriptions/subscription.service');

const ownerId = '674f1a2b3c4d5e6f7a8b9c01';
const memberId = '674f1a2b3c4d5e6f7a8b9c02';
const guestId = '674f1a2b3c4d5e6f7a8b9c03';
const now = new Date('2024-02-15T12:00:00.000Z');
const date = (day) => new Date(day + 'T00:00:00.000Z');
const makeSub = (name, overrides = {}) => ({
  ownerUserId: ownerId,
  name,
  category: 'Software',
  status: 'Active',
  currency: 'ILS',
  price: 30,
  frequency: 'monthly',
  installmentsCount: 1,
  originalBillingDate: date('2024-01-01'),
  nextBillingDate: date('2024-03-01'),
  participants: [],
  offer: null,
  ...overrides,
});

const mockRate = (t, rate) => {
  const original = env.usdToIlsRate;
  env.usdToIlsRate = rate;
  t.after(() => { env.usdToIlsRate = original; });
};

const expectedExpense = (sub, at = now) =>
  calculateMonthlyChargeBreakdown(sub, sub.ownerUserId, at).totalExpectedILS;

describe('Current month expense edge cases (Issue 5.1)', () => {
  it('counts each calendar day of leap February for an ongoing daily subscription', () => {
    const sub = makeSub('Daily', { price: 2, frequency: 'daily' });

    assert.equal(expectedExpense(sub), 58);
  });

  it('counts daily expenses only from the original billing date if a subscription starts during the month', () => {
    const sub = makeSub('New Daily', {
      price: 2,
      frequency: 'daily',
      originalBillingDate: date('2024-02-27'),
      nextBillingDate: date('2024-02-27'),
    });

    assert.equal(expectedExpense(sub), 6);
  });

  it('counts all five weekly occurrences in a month even if earlier billing dates have rolled over', () => {
    const sub = makeSub('Weekly', {
      price: 5,
      frequency: 'weekly',
      originalBillingDate: date('2024-01-04'),
      nextBillingDate: date('2024-02-22'),
    });

    assert.equal(expectedExpense(sub), 25);
  });

  it('does not count weekly occurrences before the subscription begins', () => {
    const sub = makeSub('New Weekly', {
      price: 5,
      frequency: 'weekly',
      originalBillingDate: date('2024-02-15'),
      nextBillingDate: date('2024-02-22'),
    });

    assert.equal(expectedExpense(sub), 15);
  });

  it('includes a biennial charge when due in the current month and excludes it otherwise', () => {
    const sub = makeSub('Biennial', {
      price: 70,
      frequency: 'biennial',
      originalBillingDate: date('2022-02-20'),
      nextBillingDate: date('2024-02-20'),
    });

    assert.equal(expectedExpense(sub), 70);
    assert.equal(expectedExpense(sub, date('2024-03-01')), 0);
  });
});

describe('Monthly summary aggregation (Issue 5.1)', () => {
  it('returns a zero-valued summary with all status counters for an empty list', async (t) => {
    mockRate(t, 4);
    const find = t.mock.method(repository, 'findUserSubscriptions', async () => []);

    const result = await subscriptionService.listSubscriptions(ownerId, {}, now);

    assert.deepEqual(find.mock.calls[0].arguments, [ownerId]);
    assert.deepEqual(result, {
      subscriptions: [],
      summary: {
        month: '2024-02',
        monthStart: '2024-02-01',
      monthEnd: '2024-02-29',
      asOfDate: '2024-02-15',
      paidThroughTodayILS: 0,
      remainingThisMonthILS: 0,
      totalExpectedILS: 0,
        exchangeRateUsdToIls: 4,
        counts: { active: 0, trial: 0, introductory: 0, canceled: 0 },
      },
    });
  });

  it('aggregates currencies, all frequencies, status counters, offers and personal shares', async (t) => {
    mockRate(t, 4);
    const subscriptions = [
      makeSub('Monthly ILS', { price: 30.1 }),
      makeSub('Monthly USD', { currency: 'USD', price: 12.5 }),
      makeSub('Daily', { price: 2, frequency: 'daily', originalBillingDate: date('2024-02-27'), nextBillingDate: date('2024-02-27') }),
      makeSub('Weekly', { price: 5, frequency: 'weekly', originalBillingDate: date('2024-01-04'), nextBillingDate: date('2024-02-22') }),
      makeSub('Annual installments', { price: 120, frequency: 'yearly', installmentsCount: 12, nextBillingDate: date('2025-01-01') }),
      makeSub('Biennial due', { price: 70, frequency: 'biennial', originalBillingDate: date('2022-02-20'), nextBillingDate: date('2024-02-20') }),
      makeSub('Trial', {
        status: 'Trial',
        offer: { type: 'freeTrial', startDate: date('2024-02-01'), endDate: date('2024-03-01'), price: 0 },
      }),
      makeSub('Introductory', {
        status: 'Introductory',
        offer: { type: 'introductoryPrice', startDate: date('2024-02-01'), endDate: date('2024-03-01'), price: 8, currency: 'USD', frequency: 'monthly' },
      }),
      makeSub('Canceled', { price: 100, status: 'Canceled' }),
      makeSub('Future', { price: 20, originalBillingDate: date('2024-03-01'), nextBillingDate: date('2024-03-01') }),
      makeSub('Shared USD', {
        price: 12,
        currency: 'USD',
        participants: [
          { userId: ownerId, email: 'owner@example.com', invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
          { userId: memberId, email: 'member@example.com', invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
          { userId: guestId, email: 'guest@example.com', invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
        ],
      }),
    ];
    t.mock.method(repository, 'findUserSubscriptions', async () => subscriptions);

    const result = await subscriptionService.listSubscriptions(ownerId, {}, now);
    const amounts = Object.fromEntries(
      result.subscriptions.map((sub) => [sub.name, sub.currentMonthExpectedILS])
    );

    assert.deepEqual(amounts, {
      'Monthly ILS': 30.1,
      'Monthly USD': 50,
      Daily: 6,
      Weekly: 25,
      'Annual installments': 10,
      'Biennial due': 70,
      Trial: 0,
      Introductory: 32,
      Canceled: 0,
      Future: 0,
      'Shared USD': 24,
    });
    assert.deepEqual(result.summary, {
      month: '2024-02',
      monthStart: '2024-02-01',
      monthEnd: '2024-02-29',
      asOfDate: '2024-02-15',
      paidThroughTodayILS: 161.1,
      remainingThisMonthILS: 86,
      totalExpectedILS: 247.1,
      exchangeRateUsdToIls: 4,
      counts: { active: 8, trial: 1, introductory: 1, canceled: 1 },
    });
  });

  it('reflects the filtered result when status, category and search filters are supplied', async (t) => {
    mockRate(t, 4);
    t.mock.method(repository, 'findUserSubscriptions', async () => [
      makeSub('Cloud Drive', { category: 'Cloud', price: 20 }),
      makeSub('Cloud Video', { category: 'Streaming', price: 100 }),
      makeSub('Cloud Office', { category: 'Cloud', status: 'Canceled', price: 60 }),
      makeSub('Other Drive', { category: 'Cloud', price: 50 }),
    ]);

    const result = await subscriptionService.listSubscriptions(ownerId, {
      status: 'Active', category: 'Cloud', search: ' CLOUD ',
    }, now);

    assert.deepEqual(result.subscriptions.map((sub) => sub.name), ['Cloud Drive']);
    assert.deepEqual(result.summary, {
      month: '2024-02',
      monthStart: '2024-02-01',
      monthEnd: '2024-02-29',
      asOfDate: '2024-02-15',
      paidThroughTodayILS: 20,
      remainingThisMonthILS: 0,
      totalExpectedILS: 20,
      exchangeRateUsdToIls: 4,
      counts: { active: 1, trial: 0, introductory: 0, canceled: 0 },
    });
  });

  it('rounds the final sum of multiple fractional ILS expenses', async (t) => {
    mockRate(t, 4);
    t.mock.method(repository, 'findUserSubscriptions', async () => [
      makeSub('First', { price: 0.10 }),
      makeSub('Second', { price: 0.20 }),
      makeSub('Third', { price: 0.30 }),
    ]);

    const result = await subscriptionService.listSubscriptions(ownerId, {}, now);
    assert.equal(result.summary.totalExpectedILS, 0.60);
  });
});

describe('Full billing-month regression (Issue 5.1)', () => {
  const december = date('2026-12-17');

  it('keeps an annual charge in the current month before and after billing rollover', () => {
    const due = makeSub('Annual', {
      frequency: 'yearly',
      price: 600,
      originalBillingDate: date('2025-12-01'),
      nextBillingDate: date('2026-12-01'),
    });

    assert.equal(expectedExpense(due, december), 600);
    const rolledOver = { ...due, nextBillingDate: date('2027-12-01') };
    assert.equal(expectedExpense(rolledOver, december), 600);
    assert.equal(expectedExpense(rolledOver, date('2027-01-01')), 0);
  });

  it('includes the first annual payment when the original billing date was earlier this month', () => {
    const sub = makeSub('New Annual', {
      frequency: 'yearly',
      price: 600,
      originalBillingDate: date('2026-12-01'),
      nextBillingDate: date('2027-12-01'),
    });

    assert.equal(expectedExpense(sub, december), 600);
  });

  it('never counts an annual subscription before its original billing month', () => {
    const sub = makeSub('Future Annual', {
      frequency: 'yearly',
      price: 600,
      originalBillingDate: date('2027-12-01'),
      nextBillingDate: date('2027-12-01'),
    });

    assert.equal(expectedExpense(sub, december), 0);
    assert.equal(expectedExpense(sub, date('2027-12-01')), 600);
  });

  it('keeps a biennial leap-day billing charge after rollover without counting intervening years', () => {
    const due = makeSub('Biennial', {
      frequency: 'biennial',
      price: 240,
      originalBillingDate: date('2024-02-29'),
      nextBillingDate: date('2026-02-28'),
    });

    assert.equal(expectedExpense(due, date('2026-02-28')), 240);
    const rolledOver = { ...due, nextBillingDate: date('2028-02-29') };
    assert.equal(expectedExpense(rolledOver, date('2026-02-28')), 240);
    assert.equal(expectedExpense(rolledOver, date('2027-02-28')), 0);
    assert.equal(expectedExpense(rolledOver, date('2026-03-01')), 0);
  });

  it('preserves the rolled-over annual expense in meta summary without counting canceled subscriptions', async (t) => {
    const annual = makeSub('Annual', {
      frequency: 'yearly',
      price: 600,
      originalBillingDate: date('2025-12-01'),
      nextBillingDate: date('2027-12-01'),
    });
    t.mock.method(repository, 'findUserSubscriptions', async () => [
      annual, { ...annual, name: 'Canceled Annual', status: 'Canceled' },
    ]);

    const result = await subscriptionService.listSubscriptions(ownerId, {}, december);
    assert.equal(result.summary.month, '2026-12');
    assert.equal(result.subscriptions[0].currentMonthExpectedILS, 600);
    assert.equal(result.subscriptions[1].currentMonthExpectedILS, 0);
    assert.equal(result.summary.totalExpectedILS, 600);
  });
});

describe('Free trial monthly expenses (Issue 5.4)', () => {
    const { formatSubscriptionResponse } =
        require('../../../src/modules/subscriptions/subscription.service');

    const owner = '674f1a2b3c4d5e6f7a8b9c01';
    const member = '674f1a2b3c4d5e6f7a8b9c02';
    const now = new Date('2026-12-20T12:00:00Z');

    const makeTrial = (overrides = {}) => ({
        ownerUserId: owner,
        name: 'Trial subscription',
        status: 'Trial',
        price: 60,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        originalBillingDate: new Date('2026-12-20T00:00:00Z'),
        nextBillingDate: new Date('2026-12-27T00:00:00Z'),
        participants: [],
        offer: {
            type: 'freeTrial',
            startDate: new Date('2026-12-20T00:00:00Z'),
            endDate: new Date('2026-12-27T00:00:00Z'),
            price: 0,
            currency: 'ILS',
            frequency: 'monthly',
        },
        ...overrides,
    });

    it('includes the first paid charge when the trial ends this month', () => {
        const result = formatSubscriptionResponse(makeTrial(), owner, now);

        assert.equal(result.personalShareILS, 0);
        assert.equal(result.currentMonthExpectedILS, 60);
    });

    it('excludes paid charges when the trial ends next month', () => {
        const sub = makeTrial();
        sub.offer.endDate = new Date('2027-01-03T00:00:00Z');
        sub.nextBillingDate = sub.offer.endDate;

        const result = formatSubscriptionResponse(sub, owner, now);

        assert.equal(result.currentMonthExpectedILS, 0);
    });

    it('counts daily charges only from the trial end date', () => {
        const sub = makeTrial({ frequency: 'daily', price: 10 });

        const result = formatSubscriptionResponse(sub, owner, now);

        assert.equal(result.currentMonthExpectedILS, 50);
    });

    it('calculates the regular personal share for accepted participants', () => {
        const sub = makeTrial({
            participants: [
                {
                    userId: owner,
                    email: 'owner@example.com',
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                },
                {
                    userId: member,
                    email: 'member@example.com',
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                },
            ],
        });

        for (const userId of [owner, member]) {
            const result = formatSubscriptionResponse(sub, userId, now);

            assert.equal(result.personalShareILS, 0);
            assert.equal(result.currentMonthExpectedILS, 30);
        }
    });

    it('does not count free trial days after the offer is completed', () => {
        const sub = makeTrial({ frequency: 'daily', price: 10 });

        sub.lastCompletedOffer = sub.offer;
        sub.offer = null;
        sub.status = 'Active';
        sub.nextBillingDate = new Date('2026-12-29T00:00:00Z');

        const result = formatSubscriptionResponse(
            sub,
            owner,
            new Date('2026-12-28T12:00:00Z')
        );

        assert.equal(result.currentMonthExpectedILS, 50);
    });

    it('counts weekly charges from the trial end date', () => {
        const sub = makeTrial({ frequency: 'weekly', price: 20 });
        sub.offer.endDate = new Date('2026-12-24T00:00:00Z');
        sub.nextBillingDate = sub.offer.endDate;

        assert.equal(
            formatSubscriptionResponse(sub, owner, now).currentMonthExpectedILS,
            40
        );
    });

    it('includes the annual charge after a free trial', () => {
        const sub = makeTrial({ frequency: 'yearly', price: 120 });

        assert.equal(
            formatSubscriptionResponse(sub, owner, now).currentMonthExpectedILS,
            120
        );
    });

    it('includes the biennial charge after a free trial', () => {
        const sub = makeTrial({ frequency: 'biennial', price: 240 });

        assert.equal(
            formatSubscriptionResponse(sub, owner, now).currentMonthExpectedILS,
            240
        );
    });

    it('includes only the first annual installment after a free trial', () => {
        const sub = makeTrial({
            frequency: 'yearly',
            price: 120,
            installmentsCount: 12,
        });

        assert.equal(
            formatSubscriptionResponse(sub, owner, now).currentMonthExpectedILS,
            10
        );
    });

    it('converts the future regular USD charge to ILS', () => {
        const sub = makeTrial({ currency: 'USD', price: 20 });
        const regular = makeTrial({
            currency: 'USD',
            price: 20,
            status: 'Active',
            offer: null,
        });

        const expected = formatSubscriptionResponse(
            regular, owner, now
        ).personalShareILS;

        assert.ok(expected > 0);
        assert.equal(
            formatSubscriptionResponse(sub, owner, now).currentMonthExpectedILS,
            expected
        );
    });

    it('excludes pending participants from future trial charges', () => {
        const sub = makeTrial({
            participants: [
                {
                    userId: owner,
                    email: 'owner@example.com',
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                },
                {
                    userId: member,
                    email: 'member@example.com',
                    invitationStatus: 'Pending',
                    paymentStatus: 'Unpaid',
                },
            ],
        });

        assert.equal(
            formatSubscriptionResponse(sub, owner, now).currentMonthExpectedILS,
            60
        );

        assert.equal(
            formatSubscriptionResponse(sub, member, now).currentMonthExpectedILS,
            0
        );
    });
});
