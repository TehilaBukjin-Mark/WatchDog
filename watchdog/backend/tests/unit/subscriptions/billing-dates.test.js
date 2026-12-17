const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateNextBillingDate,
  computeInitialNextBillingDate,
} = require('../../../src/modules/subscriptions/subscription.service');

const date = (value) => new Date(value);
const assertDate = (actual, expected) => {
  assert.ok(actual instanceof Date);
  assert.equal(actual.toISOString(), expected);
};

describe('Billing date edge cases (Issue 5.1)', () => {
  describe('calculateNextBillingDate', () => {
    it('preserves the 31st across a calendar year boundary', () => {
      const anchor = date('2026-12-31T00:00:00.000Z');

      assertDate(
        calculateNextBillingDate(anchor, 'monthly', anchor),
        '2027-01-31T00:00:00.000Z'
      );
    });

    it('clamps April to the 30th and restores the original 31st in May', () => {
      const anchor = date('2026-03-31T00:00:00.000Z');
      const april = calculateNextBillingDate(anchor, 'monthly', anchor);

      assertDate(april, '2026-04-30T00:00:00.000Z');
      assertDate(
        calculateNextBillingDate(anchor, 'monthly', april),
        '2026-05-31T00:00:00.000Z'
      );
    });

    it('keeps the original 30th after a shorter month', () => {
      const anchor = date('2026-01-30T00:00:00.000Z');
      const february = calculateNextBillingDate(anchor, 'monthly', anchor);

      assertDate(february, '2026-02-28T00:00:00.000Z');
      assertDate(
        calculateNextBillingDate(anchor, 'monthly', february),
        '2026-03-30T00:00:00.000Z'
      );
    });

    it('restores February 29 for a yearly subscription in the next leap year', () => {
      const anchor = date('2024-02-29T00:00:00.000Z');
      let next = anchor;

      for (const year of [2025, 2026, 2027]) {
        next = calculateNextBillingDate(anchor, 'yearly', next);
        assertDate(next, `${year}-02-28T00:00:00.000Z`);
      }

      assertDate(
        calculateNextBillingDate(anchor, 'yearly', next),
        '2028-02-29T00:00:00.000Z'
      );
    });

    it('preserves a leap-day anchor for biennial subscriptions', () => {
      const anchor = date('2024-02-29T00:00:00.000Z');
      const next = calculateNextBillingDate(anchor, 'biennial', anchor);

      assertDate(next, '2026-02-28T00:00:00.000Z');
      assertDate(
        calculateNextBillingDate(anchor, 'biennial', next),
        '2028-02-29T00:00:00.000Z'
      );
    });

    it('advances a daily subscription into the next year at UTC midnight', () => {
      const anchor = date('2026-12-31T23:59:59.999Z');

      assertDate(
        calculateNextBillingDate(anchor, 'daily', anchor),
        '2027-01-01T00:00:00.000Z'
      );
    });

    it('advances a weekly subscription across leap February', () => {
      const anchor = date('2024-02-25T00:00:00.000Z');

      assertDate(
        calculateNextBillingDate(anchor, 'weekly', anchor),
        '2024-03-03T00:00:00.000Z'
      );
    });

    it('uses the UTC day, not the local day in an ISO timestamp with an offset', () => {
      // February 1 at UTC+02:00 is still January 31 in UTC.
      const anchor = date('2026-02-01T01:00:00+02:00');

      assertDate(
        calculateNextBillingDate(anchor, 'monthly', anchor),
        '2026-02-28T00:00:00.000Z'
      );
    });

    it('does not mutate the supplied anchor or reference Date objects', () => {
      const anchor = date('2024-01-31T13:45:00.000Z');
      const reference = date('2024-02-29T08:15:00.000Z');

      assertDate(
        calculateNextBillingDate(anchor, 'monthly', reference),
        '2024-03-31T00:00:00.000Z'
      );
      assertDate(anchor, '2024-01-31T13:45:00.000Z');
      assertDate(reference, '2024-02-29T08:15:00.000Z');
    });

    it('rejects an unsupported frequency', () => {
      const anchor = date('2026-01-31T00:00:00.000Z');

      assert.throws(
        () => calculateNextBillingDate(anchor, 'quarterly', anchor),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
    });

    it('rejects an invalid original or reference date', () => {
      const valid = date('2026-01-31T00:00:00.000Z');

      assert.throws(
        () => calculateNextBillingDate('not-a-date', 'monthly', valid),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
      assert.throws(
        () => calculateNextBillingDate(valid, 'monthly', 'not-a-date'),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
    });
  });

  describe('computeInitialNextBillingDate', () => {
    it('returns the original UTC date when the subscription starts in the future', () => {
      assertDate(
        computeInitialNextBillingDate(
          date('2026-08-31T19:00:00.000Z'),
          'monthly',
          date('2026-08-01T12:00:00.000Z')
        ),
        '2026-08-31T00:00:00.000Z'
      );
    });

    it('advances to the next cycle when the original billing date is today', () => {
      assertDate(
        computeInitialNextBillingDate(
          date('2024-01-31T18:30:00.000Z'),
          'monthly',
          date('2024-01-31T09:00:00.000Z')
        ),
        '2024-02-29T00:00:00.000Z'
      );
    });

    it('skips missed monthly cycles without losing the original day', () => {
      assertDate(
        computeInitialNextBillingDate(
          date('2025-01-31T00:00:00.000Z'),
          'monthly',
          date('2026-04-30T12:00:00.000Z')
        ),
        '2026-05-31T00:00:00.000Z'
      );
    });

    it('skips missed weekly cycles while preserving the original weekday', () => {
      assertDate(
        computeInitialNextBillingDate(
          date('2024-02-18T00:00:00.000Z'),
          'weekly',
          date('2024-03-03T23:00:00.000Z')
        ),
        '2024-03-10T00:00:00.000Z'
      );
    });

    it('finds February 29 again after multiple yearly cycles', () => {
      assertDate(
        computeInitialNextBillingDate(
          date('2024-02-29T00:00:00.000Z'),
          'yearly',
          date('2027-03-01T00:00:00.000Z')
        ),
        '2028-02-29T00:00:00.000Z'
      );
    });

    it('rejects an invalid current date', () => {
      assert.throws(
        () => computeInitialNextBillingDate(
          date('2026-01-31T00:00:00.000Z'),
          'monthly',
          'not-a-date'
        ),
        { statusCode: 400, code: 'VALIDATION_ERROR' }
      );
    });
  });
});
