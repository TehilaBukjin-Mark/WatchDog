const { test } = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateMonthlyChargeBreakdown,
} = require('../../../src/modules/subscriptions/subscription.service');

const userId = '507f1f77bcf86cd799439011';

const makeSubscription = (overrides = {}) => ({
  ownerUserId: userId,
  price: 10,
  currency: 'ILS',
  frequency: 'daily',
  installmentsCount: 1,
  status: 'Active',
  originalBillingDate: new Date('2024-01-01'),
  participants: [],
  ...overrides,
});

const calculate = (overrides, date) =>
  calculateMonthlyChargeBreakdown(
    makeSubscription(overrides),
    userId,
    new Date(date)
  );

const check = (result, paid, remaining, count) => {
  assert.equal(result.paidThroughTodayILS, paid);
  assert.equal(result.remainingThisMonthILS, remaining);
  assert.equal(result.totalExpectedILS, Math.round((paid + remaining) * 100) / 100);
  assert.equal(result.charges.length, count);
  assert.equal(
    Math.round(result.charges.reduce(
      (sum, charge) => sum + charge.amountILS, 0
    ) * 100),
    Math.round(result.totalExpectedILS * 100)
  );
};

test('Daily billing in a 31-day month', () => {
  check(calculate({}, '2024-01-15'), 150, 160, 31);
});

test('Daily billing in leap February', () => {
  check(calculate({}, '2024-02-15'), 150, 140, 29);
});

test('Daily billing in non-leap February', () => {
  check(calculate({}, '2025-02-15'), 150, 130, 28);
});

test('Daily billing in a 30-day month', () => {
  check(calculate({}, '2024-04-15'), 150, 150, 30);
});

test('Subscription starts later this month', () => {
  check(calculate({
    originalBillingDate: new Date('2024-01-20'),
  }, '2024-01-15'), 0, 120, 12);
});

test('Five weekly charges including today', () => {
  check(calculate({
    frequency: 'weekly',
  }, '2024-01-15'), 30, 20, 5);
});

test('Monthly charge today belongs to elapsed charges', () => {
  check(calculate({
    frequency: 'monthly',
    originalBillingDate: new Date('2024-01-15'),
  }, '2024-02-15'), 10, 0, 1);
});

test('Future monthly charge belongs to remaining charges', () => {
  check(calculate({
    frequency: 'monthly',
    originalBillingDate: new Date('2024-01-20'),
  }, '2024-02-15'), 0, 10, 1);
});

test('Annual subscription outside its billing month', () => {
  check(calculate({
    frequency: 'yearly',
  }, '2024-02-15'), 0, 0, 0);
});

test('Annual installment instead of full annual price', () => {
  check(calculate({
    frequency: 'yearly',
    price: 1200,
    installmentsCount: 12,
  }, '2024-02-15'), 100, 0, 1);
});

test('Free trial ending during the month', () => {
  check(calculate({
    status: 'Trial',
    offer: {
      type: 'freeTrial',
      startDate: new Date('2024-01-01'),
      endDate: new Date('2024-01-20'),
    },
  }, '2024-01-15'), 0, 120, 12);
});

test('Introductory price changes during the month', () => {
  check(calculate({
    status: 'Introductory',
    offer: {
      type: 'introductoryPrice',
      startDate: new Date('2024-01-01'),
      endDate: new Date('2024-01-16'),
      price: 5,
      currency: 'ILS',
      frequency: 'daily',
    },
  }, '2024-01-15'), 75, 160, 31);
});

test('Canceled subscription preserves existing exclusion policy', () => {
  check(calculate({
    status: 'Canceled',
  }, '2024-01-15'), 0, 0, 0);
});

test('No remaining charges on the last day of the month', () => {
  check(calculate({}, '2024-01-31'), 310, 0, 31);
});

test('Fractional daily charges preserve monthly precision', () => {
  const result = calculate({
    price: 0.19,
  }, '2024-01-15');

  check(result, 2.85, 3.04, 31);
});

test('USD charges use the configured exchange rate', () => {
  const { convertToILS } = require('../../../src/utils/currency');

  const amountILS = convertToILS(10, 'USD');

  const result = calculate({
    currency: 'USD',
    frequency: 'monthly',
  }, '2024-01-15');

  check(result, amountILS, 0, 1);
});

test('Fractional annual installment is rounded correctly', () => {
  check(calculate({
    frequency: 'yearly',
    price: 100,
    installmentsCount: 3,
  }, '2024-02-15'), 33.33, 0, 1);
});

// Monthly breakdown additional edge cases

test('Monthly breakdown resets at the start of a new month', () => {
  check(calculate({}, '2024-01-31'), 310, 0, 31);
  check(calculate({}, '2024-02-01'), 10, 280, 29);
});

test('Subscription starting next month contributes nothing', () => {
  check(calculate({
    originalBillingDate: new Date('2024-02-01'),
  }, '2024-01-31'), 0, 0, 0);
});

test('Monthly billing on day 31 clamps to February end', () => {
  check(calculate({
    frequency: 'monthly',
    originalBillingDate: new Date('2024-01-31'),
  }, '2024-02-28'), 0, 10, 1);

  check(calculate({
    frequency: 'monthly',
    originalBillingDate: new Date('2024-01-31'),
  }, '2024-02-29'), 10, 0, 1);
});

test('Shared monthly charge includes owner and accepted member only', () => {
  const memberId = '507f1f77bcf86cd799439012';
  const pendingId = '507f1f77bcf86cd799439013';

  const subscription = makeSubscription({
    frequency: 'monthly',
    price: 90,
    participants: [
      {
        userId,
        invitationStatus: 'Accepted',
        paymentStatus: 'Unpaid',
      },
      {
        userId: memberId,
        invitationStatus: 'Accepted',
        paymentStatus: 'Paid',
      },
      {
        userId: pendingId,
        invitationStatus: 'Pending',
        paymentStatus: 'Unpaid',
      },
    ],
  });

  const now = new Date('2024-01-15');

  check(calculateMonthlyChargeBreakdown(
    subscription, userId, now
  ), 45, 0, 1);

  check(calculateMonthlyChargeBreakdown(
    subscription, memberId, now
  ), 45, 0, 1);

  check(calculateMonthlyChargeBreakdown(
    subscription, pendingId, now
  ), 0, 0, 0);
});

test('Shared charge assigns rounding remainder to owner', () => {
  const members = [
    userId,
    '507f1f77bcf86cd799439012',
    '507f1f77bcf86cd799439013',
  ];

  const subscription = makeSubscription({
    frequency: 'monthly',
    price: 100,
    participants: members.map(id => ({
      userId: id,
      invitationStatus: 'Accepted',
      paymentStatus: 'Unpaid',
    })),
  });

  const now = new Date('2024-01-15');

  const results = members.map(id =>
    calculateMonthlyChargeBreakdown(subscription, id, now)
  );

  check(results[0], 33.34, 0, 1);
  check(results[1], 33.33, 0, 1);
  check(results[2], 33.33, 0, 1);

  assert.equal(
    Math.round(results.reduce(
      (sum, result) => sum + result.totalExpectedILS, 0
    ) * 100),
    10000
  );
});

test('USD annual installment uses rounded charge conversion', () => {
  const { convertToILS, roundAmount } =
    require('../../../src/utils/currency');

  const expected = roundAmount(convertToILS(33.33, 'USD'));

  const result = calculate({
    frequency: 'yearly',
    price: 100,
    currency: 'USD',
    installmentsCount: 3,
  }, '2024-02-15');

  check(result, expected, 0, 1);
  assert.equal(result.charges[0].amount, 33.33);
  assert.equal(result.charges[0].currency, 'USD');
});

test('Charge dates and elapsed flags match calendar boundaries', () => {
  const result = calculate({}, '2024-01-15');

  assert.equal(result.charges[0].date, '2024-01-01');
  assert.equal(result.charges[30].date, '2024-01-31');

  assert.equal(result.charges[14].date, '2024-01-15');
  assert.equal(result.charges[14].throughToday, true);

  assert.equal(result.charges[15].date, '2024-01-16');
  assert.equal(result.charges[15].throughToday, false);

  assert.equal(
    new Set(result.charges.map(c => c.date)).size,
    31
  );
});

test('Annual installment cycle ends after the configured payments', () => {
  const subscription = {
    frequency: 'yearly',
    price: 1200,
    installmentsCount: 3,
  };

  check(calculate(subscription, '2024-03-15'), 400, 0, 1);
  check(calculate(subscription, '2024-04-15'), 0, 0, 0);
  check(calculate(subscription, '2025-01-15'), 400, 0, 1);
});
