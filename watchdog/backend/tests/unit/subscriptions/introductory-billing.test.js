const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const env = require('../../../src/config/env');
const { formatSubscriptionResponse } = require(
  '../../../src/modules/subscriptions/subscription.service'
);

const date = (value) => new Date(value + 'T00:00:00.000Z');
const owner = 'owner';
const member = 'member';
const pending = 'pending';

const makeSub = (overrides = {}, offerOverrides = {}) => ({
  ownerUserId: owner,
  name: 'Test plan',
  category: 'Other',
  price: 10,
  currency: 'ILS',
  frequency: 'daily',
  installmentsCount: 1,
  status: 'Introductory',
  originalBillingDate: date('2026-12-01'),
  nextBillingDate: date('2026-12-11'),
  participants: [],
  offer: {
    type: 'introductoryPrice',
    startDate: date('2026-12-01'),
    endDate: date('2026-12-16'),
    price: 5,
    currency: 'ILS',
    frequency: 'daily',
    ...offerOverrides,
  },
  ...overrides,
});

const monthlyExpense = (sub, at, user = owner) =>
  formatSubscriptionResponse(sub, user, date(at)).currentMonthExpectedILS;

const completed = (sub) => ({
  ...sub,
  status: 'Active',
  lastCompletedOffer: sub.offer,
  offer: null,
});

describe('Introductory billing in the current month', () => {
  it('counts both prices before and after the offer ends, even after transition', () => {
    const sub = makeSub();
    assert.equal(monthlyExpense(sub, '2026-12-10'), 235);
    assert.equal(monthlyExpense(sub, '2026-12-20'), 235);
    assert.equal(monthlyExpense(completed(sub), '2026-12-20'), 235);
    assert.equal(monthlyExpense(completed(sub), '2027-01-10'), 310);
  });

  it('uses the regular monthly price when the offer ends before the charge', () => {
    const sub = makeSub({
      price: 30, frequency: 'monthly',
      originalBillingDate: date('2026-11-10'),
      nextBillingDate: date('2026-12-10'),
    }, {
      price: 10, frequency: 'monthly',
      startDate: date('2026-11-10'), endDate: date('2026-12-05'),
    });
    assert.equal(monthlyExpense(sub, '2026-12-01'), 30);
    assert.equal(monthlyExpense(completed(sub), '2026-12-20'), 30);
  });

  it('preserves a discounted monthly payment already incurred before expiry', () => {
    const sub = makeSub({
      price: 30, frequency: 'monthly',
      originalBillingDate: date('2026-11-10'),
      nextBillingDate: date('2026-12-10'),
    }, {
      price: 10, frequency: 'monthly',
      startDate: date('2026-11-10'), endDate: date('2026-12-15'),
    });
    assert.equal(monthlyExpense(sub, '2026-12-01'), 10);
    assert.equal(monthlyExpense(completed(sub), '2026-12-20'), 10);
  });

  it('uses the regular price at the exclusive offer end boundary', () => {
    const sub = makeSub({
      price: 30, frequency: 'monthly',
      originalBillingDate: date('2026-11-10'),
    }, {
      price: 10, frequency: 'monthly',
      startDate: date('2026-11-10'), endDate: date('2026-12-10'),
    });
    assert.equal(monthlyExpense(sub, '2026-12-01'), 30);
  });

  it('keeps the original billing anchor with a weekly offer and monthly regular plan', () => {
    const sub = makeSub({ frequency: 'monthly', price: 30 }, { frequency: 'weekly' });
    assert.equal(monthlyExpense(sub, '2026-12-10'), 15);
    assert.equal(monthlyExpense(completed(sub), '2027-01-10'), 30);
  });

  it('includes regular charges both before and after a future offer within the month', () => {
    const sub = makeSub({}, { startDate: date('2026-12-11'), endDate: date('2026-12-21') });
    assert.equal(monthlyExpense(sub, '2026-12-05'), 260);
  });

  it('converts each charge in its currency and counts only accepted users', (t) => {
    const originalRate = env.usdToIlsRate;
    env.usdToIlsRate = 4;
    t.after(() => { env.usdToIlsRate = originalRate; });
    const sub = makeSub({
      participants: [
        { userId: owner, invitationStatus: 'Accepted' },
        { userId: member, invitationStatus: 'Accepted' },
        { userId: pending, invitationStatus: 'Pending' },
      ],
    }, { currency: 'USD' });
    for (const user of [owner, member]) {
      assert.equal(monthlyExpense(sub, '2026-12-10', user), 230);
      assert.equal(monthlyExpense(completed(sub), '2026-12-20', user), 230);
    }
    assert.equal(monthlyExpense(sub, '2026-12-10', pending), 0);
  });

  it('uses the regular yearly installment when its scheduled date is after the offer', () => {
    const sub = makeSub({
      frequency: 'yearly', price: 120, installmentsCount: 6,
      originalBillingDate: date('2026-10-31'),
    }, { frequency: 'monthly', endDate: date('2026-12-15') });
    assert.equal(monthlyExpense(sub, '2026-12-10'), 20);
    assert.equal(monthlyExpense(completed(sub), '2027-04-10'), 0);
  });

  it('clamps the monthly charge to February 29 without losing its original day', () => {
    const sub = makeSub({
      frequency: 'monthly', price: 30,
      originalBillingDate: date('2028-01-31'),
    }, {
      frequency: 'monthly', price: 10,
      startDate: date('2028-02-01'), endDate: date('2028-03-01'),
    });
    assert.equal(monthlyExpense(sub, '2028-02-10'), 10);
    assert.equal(monthlyExpense(completed(sub), '2028-03-10'), 30);
  });

  it('does not count a canceled subscription', () => {
    assert.equal(monthlyExpense(makeSub({ status: 'Canceled' }), '2026-12-10'), 0);
  });
});
