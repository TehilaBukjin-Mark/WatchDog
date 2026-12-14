const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    calculateWarrantyEndDate,
    calculateDaysUntilExpiration,
    isWarrantyExpired,
} = require('../../../src/utils/warranty.utils');

describe('calculateWarrantyEndDate', () => {
    it('calculates warranty duration in months', () => {
        const result = calculateWarrantyEndDate(
            '2026-01-15', 3, 'months'
        );

        assert.equal(
            result.toISOString(),
            '2026-04-15T00:00:00.000Z'
        );
    });

    it('calculates warranty duration in years', () => {
        const result = calculateWarrantyEndDate(
            '2026-06-15', 2, 'years'
        );

        assert.equal(
            result.toISOString(),
            '2028-06-15T00:00:00.000Z'
        );
    });

    it('handles February in a non-leap year', () => {
        const result = calculateWarrantyEndDate(
            '2026-01-31', 1, 'months'
        );

        assert.equal(
            result.toISOString(),
            '2026-02-28T00:00:00.000Z'
        );
    });

    it('handles February in a leap year', () => {
        const result = calculateWarrantyEndDate(
            '2028-01-31', 1, 'months'
        );

        assert.equal(
            result.toISOString(),
            '2028-02-29T00:00:00.000Z'
        );
    });

    it('handles months with 30 days', () => {
        const result = calculateWarrantyEndDate(
            '2026-03-31', 1, 'months'
        );

        assert.equal(
            result.toISOString(),
            '2026-04-30T00:00:00.000Z'
        );
    });

    it('preserves the original day when possible', () => {
        const result = calculateWarrantyEndDate(
            '2026-01-31', 2, 'months'
        );

        assert.equal(
            result.toISOString(),
            '2026-03-31T00:00:00.000Z'
        );
    });

    it('handles a leap day followed by a non-leap year', () => {
        const result = calculateWarrantyEndDate(
            '2028-02-29', 1, 'years'
        );

        assert.equal(
            result.toISOString(),
            '2029-02-28T00:00:00.000Z'
        );
    });

    it('handles transitions between calendar years', () => {
        const result = calculateWarrantyEndDate(
            '2026-12-15', 2, 'months'
        );

        assert.equal(
            result.toISOString(),
            '2027-02-15T00:00:00.000Z'
        );
    });

    it('rejects invalid purchase dates', () => {
        for (const date of ['invalid-date', null, undefined]) {
            assert.throws(
                () => calculateWarrantyEndDate(date, 1, 'months'),
                TypeError
            );
        }
    });

    it('rejects invalid duration values', () => {
        const invalidValues = [
            0, -1, 1.5, NaN, Infinity, '12', null, undefined,
        ];

        for (const value of invalidValues) {
            assert.throws(
                () => calculateWarrantyEndDate(
                    '2026-01-01', value, 'months'
                ),
                TypeError
            );
        }
    });

    it('rejects unsupported duration units', () => {
        assert.throws(
            () => calculateWarrantyEndDate(
                '2026-01-01', 12, 'days'
            ),
            TypeError
        );
    });

    it('rejects dates outside the supported range', () => {
        assert.throws(
            () => calculateWarrantyEndDate(
                '2026-01-01',
                Number.MAX_SAFE_INTEGER,
                'years'
            ),
            RangeError
        );
    });

        it('rejects dates that become invalid during month-end calculation', () => {
        assert.throws(
            () => calculateWarrantyEndDate(
                '+275760-08-01',
                1,
                'months'
            ),
            {
                name: 'RangeError',
                message: 'Warranty end date is out of range',
            }
        );
    });

    it('does not mutate the original purchase date', () => {
        const purchaseDate = new Date(
            '2026-01-31T15:30:00.000Z'
        );

        const originalValue = purchaseDate.getTime();

        calculateWarrantyEndDate(purchaseDate, 1, 'months');

        assert.equal(purchaseDate.getTime(), originalValue);
    });
});

describe('calculateDaysUntilExpiration', () => {
    it('returns positive days for an active warranty', () => {
        assert.equal(
            calculateDaysUntilExpiration(
                '2026-06-30', '2026-06-20'
            ),
            10
        );
    });

    it('returns zero on the expiration date', () => {
        assert.equal(
            calculateDaysUntilExpiration(
                '2026-06-30', '2026-06-30'
            ),
            0
        );
    });

    it('returns negative days for an expired warranty', () => {
        assert.equal(
            calculateDaysUntilExpiration(
                '2026-06-20', '2026-06-30'
            ),
            -10
        );
    });

    it('calculates calendar days regardless of time of day', () => {
        assert.equal(
            calculateDaysUntilExpiration(
                '2026-06-30T01:00:00.000Z',
                '2026-06-29T23:00:00.000Z'
            ),
            1
        );
    });

    it('handles leap days correctly', () => {
        assert.equal(
            calculateDaysUntilExpiration(
                '2028-03-01', '2028-02-28'
            ),
            2
        );
    });

    it('rejects invalid expiration dates', () => {
        assert.throws(
            () => calculateDaysUntilExpiration(
                'invalid-date', '2026-06-30'
            ),
            TypeError
        );
    });

    it('rejects invalid reference dates', () => {
        assert.throws(
            () => calculateDaysUntilExpiration(
                '2026-06-30', undefined
            ),
            TypeError
        );
    });

    it('does not mutate the original dates', () => {
        const endDate = new Date('2026-06-30T15:00:00Z');
        const referenceDate = new Date('2026-06-20T10:00:00Z');

        const originalEnd = endDate.getTime();
        const originalReference = referenceDate.getTime();

        calculateDaysUntilExpiration(endDate, referenceDate);

        assert.equal(endDate.getTime(), originalEnd);
        assert.equal(referenceDate.getTime(), originalReference);
    });
});

describe('isWarrantyExpired', () => {
    it('returns false before the expiration date', () => {
        assert.equal(
            isWarrantyExpired('2026-06-30', '2026-06-29'),
            false
        );
    });

    it('returns false on the expiration date', () => {
        assert.equal(
            isWarrantyExpired('2026-06-30', '2026-06-30'),
            false
        );
    });

    it('returns true after the expiration date', () => {
        assert.equal(
            isWarrantyExpired('2026-06-30', '2026-07-01'),
            true
        );
    });

    it('rejects invalid dates', () => {
        assert.throws(
            () => isWarrantyExpired('invalid-date', '2026-06-30'),
            TypeError
        );
    });
});