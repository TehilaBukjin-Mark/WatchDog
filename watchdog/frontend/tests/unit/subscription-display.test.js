import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

import i18n from '../../src/i18n/index.js';
import {
    getNextChargeDate,
    getNextChargeAmount,
    getSubscriptionDisplayPrice,
    filterAndSortSubscriptions
} from '../../src/utils/subscriptions.utils.js';

describe('Subscription display regression (Issue 5.4)', () => {
    afterEach(async () => {
        await i18n.changeLanguage('en');
    });

    const yearly = {
        name: 'Yearly plan',
        status: 'Active',
        frequency: 'yearly',
        currency: 'ILS',
        installmentsCount: 12,
        totalActivePrice: 120,
        currentMonthExpectedILS: 10,
        nextBillingDate: '2027-12-21',
        nextInstallmentDate: '2027-01-21'
    };

    it('prefers installment date over annual renewal', () => {
        assert.equal(getNextChargeDate(yearly), '2027-01-21');
    });

    it('falls back to billing date for invalid installments', () => {
        for (const value of [null, undefined, '', 'invalid']) {
            assert.equal(
                getNextChargeDate({
                    ...yearly,
                    nextInstallmentDate: value
                }),
                '2027-12-21'
            );
        }
    });

    it('returns null when both dates are invalid', () => {
        assert.equal(getNextChargeDate({
            ...yearly,
            nextInstallmentDate: 'invalid',
            nextBillingDate: null
        }), null);
    });

    it('returns no upcoming date for canceled subscriptions', () => {
        assert.equal(getNextChargeDate({
            ...yearly,
            status: 'Canceled'
        }), null);
    });

    it('returns a single yearly installment amount', () => {
        assert.equal(getNextChargeAmount(yearly), 10);
    });

    it('returns the personal installment amount for shared plans', () => {
        assert.equal(getNextChargeAmount({
            ...yearly,
            isShared: true,
            personalShare: 60
        }), 5);
    });

    it('returns the full charge for yearly plans without installments', () => {
        assert.equal(getNextChargeAmount({
            ...yearly,
            installmentsCount: 1
        }), 120);
    });

    it('does not confuse daily charges with monthly expenses', () => {
        assert.equal(getNextChargeAmount({
            status: 'Active',
            frequency: 'daily',
            totalActivePrice: 10,
            currentMonthExpectedILS: 110
        }), 10);
    });

    it('does not confuse weekly charges with monthly expenses', () => {
        assert.equal(getNextChargeAmount({
            status: 'Active',
            frequency: 'weekly',
            totalActivePrice: 20,
            currentMonthExpectedILS: 40
        }), 20);
    });

    it('preserves the original currency amount', () => {
        assert.equal(getNextChargeAmount({
            status: 'Active',
            frequency: 'monthly',
            currency: 'USD',
            totalActivePrice: 10,
            currentMonthExpectedILS: 36.5
        }), 10);
    });

    it('uses the personal share for regular shared plans', () => {
        assert.equal(getNextChargeAmount({
            status: 'Active',
            frequency: 'monthly',
            isShared: true,
            personalShare: 33.34,
            totalActivePrice: 100
        }), 33.34);
    });

    it('preserves introductory billing terms', () => {
        assert.equal(getNextChargeAmount({
            ...yearly,
            status: 'Introductory',
            offer: { type: 'introductoryPrice' },
            totalActivePrice: 20
        }), 20);
    });

    it('excludes canceled and trial subscriptions from paid charges', () => {
        for (const status of ['Canceled', 'Trial']) {
            assert.equal(getNextChargeAmount({
                ...yearly,
                status
            }), 0);
        }
    });

    it('excludes zero, missing and invalid charge amounts', () => {
        for (const amount of [0, null, undefined, NaN, Infinity, -10]) {
            assert.equal(getNextChargeAmount({
                ...yearly,
                totalActivePrice: amount
            }), 0);
        }
    });

    it('excludes pending participants with no personal charge', () => {
        assert.equal(getNextChargeAmount({
            ...yearly,
            isShared: true,
            personalShare: 0
        }), 0);
    });

    it('finds subscriptions by the displayed installment date', () => {
        assert.deepEqual(
            filterAndSortSubscriptions([yearly], {
                search: 'Jan 21'
            }),
            [yearly]
        );
    });

    it('finds subscriptions by the displayed installment date in Hebrew', async () => {
        await i18n.changeLanguage('he');

        assert.deepEqual(
            filterAndSortSubscriptions([yearly], {
                search: '21 בינו׳'
            }),
            [yearly]
        );
    });

    it('does not search hidden installment or renewal ISO dates', () => {
        for (const search of ['2027-01-21', '2027-12-21', 'Dec 21']) {
            assert.deepEqual(
                filterAndSortSubscriptions([yearly], { search }),
                []
            );
        }
    });

    it('does not match "12" when the displayed next charge is Jan 18', () => {
        const trial = {
            name: 'Disney+',
            status: 'Trial',
            category: 'Streaming',
            nextBillingDate: '2027-01-18',
            nextCharge: { date: '2027-01-18T00:00:00.000Z' },
            offer: { type: 'freeTrial', endDate: '2026-12-18T00:00:00.000Z' }
        };

        assert.deepEqual(
            filterAndSortSubscriptions([trial], { search: '12' }),
            []
        );
        assert.deepEqual(
            filterAndSortSubscriptions([trial], { search: 'Jan 18' }),
            [trial]
        );
    });
});

describe('Subscription price display', () => {
    const plan = {
        status: 'Active',
        price: 120,
        totalActivePrice: 120,
        currency: 'ILS',
        personalShare: 40
    };

    it('keeps the original currency and full yearly price', () => {
        assert.deepEqual(
            getSubscriptionDisplayPrice({
                ...plan,
                currency: 'USD',
                frequency: 'yearly',
                installmentsCount: 12
            }),
            { amount: 120, currency: 'USD' }
        );
    });

    it('uses the full price for the owner and personal share for a member', () => {
        assert.deepEqual(
            getSubscriptionDisplayPrice({
                ...plan, isShared: true, isOwner: true
            }),
            { amount: 120, currency: 'ILS' }
        );

        assert.deepEqual(
            getSubscriptionDisplayPrice({
                ...plan, isShared: true, isOwner: false
            }),
            { amount: 40, currency: 'ILS' }
        );
    });

    it('shows zero during a free trial', () => {
        assert.deepEqual(
            getSubscriptionDisplayPrice({ ...plan, status: 'Trial' }),
            { amount: 0, currency: 'ILS' }
        );
    });

    it('uses the active introductory price and currency', () => {
        assert.deepEqual(
            getSubscriptionDisplayPrice({
                ...plan,
                status: 'Introductory',
                totalActivePrice: 15,
                offer: { currency: 'USD', price: 15 }
            }),
            { amount: 15, currency: 'USD' }
        );
    });

    it('does not display a charge for canceled subscriptions', () => {
        assert.equal(
            getSubscriptionDisplayPrice({ ...plan, status: 'Canceled' }),
            null
        );
    });

    it('falls back to the base price when the active price is missing', () => {
        assert.deepEqual(
            getSubscriptionDisplayPrice({
                ...plan, totalActivePrice: undefined
            }),
            { amount: 120, currency: 'ILS' }
        );
    });

    it('preserves a valid zero active price', () => {
        assert.deepEqual(
            getSubscriptionDisplayPrice({
                ...plan, totalActivePrice: 0
            }),
            { amount: 0, currency: 'ILS' }
        );
    });
});
