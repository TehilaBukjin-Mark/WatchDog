const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  formatSubscriptionResponse,
  getSubscriptionChargeOnDate,
  getNextScheduledCharge,
} = require('../../../src/modules/subscriptions/subscription.service');

const date = value => new Date(value + 'T00:00:00.000Z');
const base = (overrides = {}) => ({
  ownerUserId: 'owner',
  name: 'Plan',
  category: 'Other',
  price: 30,
  currency: 'ILS',
  frequency: 'monthly',
  installmentsCount: 1,
  status: 'Active',
  originalBillingDate: date('2026-11-10'),
  nextBillingDate: date('2026-12-10'),
  participants: [],
  offer: null,
  ...overrides,
});

const introductory = (overrides = {}) => base({
  status: 'Introductory',
  offer: {
    type: 'introductoryPrice',
    price: 10,
    currency: 'USD',
    frequency: 'monthly',
    startDate: date('2026-11-10'),
    endDate: date('2026-12-05'),
    ...overrides,
  }
});

const next = (sub, day, user = 'owner') =>
  formatSubscriptionResponse(sub, user, date(day)).nextCharge;

describe('Next charge uses the billing terms on its scheduled date', () => {
  it('uses the regular currency and amount if the introductory price expires before billing', () => {
    const sub = introductory();
    const result = formatSubscriptionResponse(sub, 'owner', date('2026-12-01'));
    assert.equal(result.totalActivePrice, 10);
    assert.deepEqual(result.nextCharge, {
      date: date('2026-12-10'), amount: 30, totalAmount: 30,
      currency: 'ILS', frequency: 'monthly', installmentsCount: 1,
    });
  });

  it('uses promotional terms when the charge occurs before the end of the offer', () => {
    const result = next(introductory({ endDate: date('2026-12-15') }), '2026-12-01');
    assert.equal(result.amount, 10);
    assert.equal(result.currency, 'USD');
    assert.equal(result.date.getTime(), date('2026-12-10').getTime());
  });

  it('does not create an extra charge just because a monthly offer ends', () => {
    const sub = introductory({ endDate: date('2026-12-15') });
    assert.equal(next(sub, '2026-12-11').date.getTime(), date('2027-01-10').getTime());
    assert.equal(next(sub, '2026-12-11').amount, 30);
  });

  it('switches frequency using the regular billing anchor, not the old cached billing date', () => {
    const sub = introductory({ frequency: 'weekly', endDate: date('2026-12-05') });
    sub.nextBillingDate = date('2026-12-08');
    const result = next(sub, '2026-12-04');
    assert.equal(result.date.getTime(), date('2026-12-10').getTime());
    assert.equal(result.frequency, 'monthly');
  });

  it('uses the next accepted participant share and regular currency', () => {
    const sub = introductory();
    sub.participants = [
      { userId: 'owner', invitationStatus: 'Accepted' },
      { userId: 'member', invitationStatus: 'Accepted' },
      { userId: 'pending', invitationStatus: 'Pending' },
    ];
    assert.equal(next(sub, '2026-12-01', 'member').amount, 15);
    assert.equal(next(sub, '2026-12-01', 'pending').amount, 0);
    assert.equal(next(sub, '2026-12-01', 'owner').totalAmount, 30);
  });

  it('shows the first future regular charge while the current free trial remains free', () => {
    const sub = base({
      status: 'Trial',
      offer: {
        type: 'freeTrial', price: 0, frequency: 'monthly', currency: 'ILS',
        startDate: date('2026-11-10'), endDate: date('2026-12-27'),
      },
    });
    const result = formatSubscriptionResponse(sub, 'owner', date('2026-12-01'));
    assert.equal(result.totalActivePrice, 0);
    assert.equal(result.nextCharge.amount, 30);
    assert.equal(result.nextCharge.date.getTime(), date('2026-12-27').getTime());
  });

  it('shows one installment, not the annual price, and skips months without a payment', () => {
    const sub = base({
      price: 1200, frequency: 'yearly', installmentsCount: 6,
      originalBillingDate: date('2026-01-31'),
      nextBillingDate: date('2027-01-31'),
    });
    const nextFebruary = next(sub, '2026-02-01');
    assert.equal(nextFebruary.amount, 200);
    assert.equal(nextFebruary.date.getTime(), date('2026-02-28').getTime());
    assert.equal(next(sub, '2026-06-30').date.getTime(), date('2027-01-31').getTime());
  });

  it('returns no scheduled charge for canceled plans', () => {
    assert.equal(next(base({ status: 'Canceled' }), '2026-12-01'), null);
  });

  it('returns the same billing terms for a scheduled charge and a specific charge date', () => {
    const sub = introductory();
    const upcoming = getNextScheduledCharge(sub, date('2026-12-01'));
    assert.deepEqual(getSubscriptionChargeOnDate(sub, upcoming.date), {
      price: 30, currency: 'ILS', frequency: 'monthly', installmentsCount: 1,
    });
    assert.equal(getSubscriptionChargeOnDate(sub, date('2026-12-05')), null);
  });
});
