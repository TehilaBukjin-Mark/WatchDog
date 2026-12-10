const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateNextBillingDate,
  getActiveBillingTerms,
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
    it('returns price 0 during active Trial and regular price after trial ends', () => {
      const sub = {
        price: 49.9,
        currency: 'ILS',
        frequency: 'monthly',
        status: 'Trial',
        offer: {
          type: 'freeTrial',
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2026-12-15T00:00:00.000Z'),
          price: 0,
        },
      };

      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-10T00:00:00.000Z')),
        { price: 0, currency: 'ILS', frequency: 'monthly' }
      );

      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-20T00:00:00.000Z')),
        { price: 49.9, currency: 'ILS', frequency: 'monthly' }
      );
    });

    it('returns Introductory offer price/currency/frequency while offer is active', () => {
      const sub = {
        price: 20,
        currency: 'USD',
        frequency: 'yearly',
        status: 'Introductory',
        offer: {
          type: 'introductoryPrice',
          startDate: new Date('2026-12-01T00:00:00.000Z'),
          endDate: new Date('2027-03-01T00:00:00.000Z'),
          price: 5,
          currency: 'USD',
          frequency: 'monthly',
        },
      };

      assert.deepEqual(
        getActiveBillingTerms(sub, new Date('2026-12-10T00:00:00.000Z')),
        { price: 5, currency: 'USD', frequency: 'monthly' }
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