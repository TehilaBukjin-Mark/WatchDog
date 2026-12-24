import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    getNextChargeDate,
    getNextChargeAmount,
    getNextChargeCurrency,
    getNextChargeTotalAmount,
    getNextChargeFrequency,
} from '../../src/utils/subscriptions.utils.js';

describe('Server-calculated next charge', () => {
    const subscription = {
        status: 'Introductory',
        offer: { currency: 'USD', frequency: 'weekly' },
        totalActivePrice: 10,
        personalShare: 5,
        isShared: true,
        nextBillingDate: '2026-12-08',
        nextCharge: {
            date: '2026-12-10', amount: 15, totalAmount: 30,
            currency: 'ILS', frequency: 'monthly', installmentsCount: 1,
        },
    };

    it('uses server date, currency, amount and frequency rather than the current offer', () => {
        assert.equal(getNextChargeDate(subscription), '2026-12-10');
        assert.equal(getNextChargeAmount(subscription), 15);
        assert.equal(getNextChargeTotalAmount(subscription), 30);
        assert.equal(getNextChargeCurrency(subscription), 'ILS');
        assert.equal(getNextChargeFrequency(subscription), 'monthly');
    });

    it('does not divide a server-calculated installment amount twice', () => {
        const plan = {
            ...subscription,
            status: 'Active', frequency: 'yearly', installmentsCount: 12, offer: null,
            nextCharge: { date: '2026-12-10', amount: 5, totalAmount: 10,
                currency: 'ILS', frequency: 'yearly', installmentsCount: 12 },
        };
        assert.equal(getNextChargeAmount(plan), 5);
        assert.equal(getNextChargeTotalAmount(plan), 10);
        assert.equal(getNextChargeFrequency(plan), 'monthly');
    });

    it('displays the first future paid charge even when the current price is free', () => {
        assert.equal(getNextChargeAmount({ ...subscription, status: 'Trial' }), 15);
        assert.equal(getNextChargeAmount({ ...subscription, status: 'Trial', nextCharge: null }), 0);
    });

    it('honors no-charge responses and excludes canceled plans', () => {
        assert.equal(getNextChargeDate({ ...subscription, nextCharge: null }), null);
        assert.equal(getNextChargeAmount({ ...subscription, nextCharge: null }), 0);
        assert.equal(getNextChargeAmount({ ...subscription, status: 'Canceled' }), 0);
        assert.equal(getNextChargeDate({ ...subscription, status: 'Canceled' }), null);
    });
});
