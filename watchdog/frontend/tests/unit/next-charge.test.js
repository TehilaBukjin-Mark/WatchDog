import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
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


describe('Monthly cost card in English and Hebrew', () => {
    it('renders localized server totals and monthly progress', async () => {
        const server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom'
        });

        try {
            const { default: i18n } =
                await server.ssrLoadModule('/src/i18n/index.js');

            const { default: DashboardHighlights } =
                await server.ssrLoadModule(
                    '/src/components/subscriptions/DashboardHighlights.jsx'
                );

            const summary = {
                totalExpectedILS: 150.85,
                paidThroughTodayILS: 30.85,
                remainingThisMonthILS: 120,
                monthStart: '2026-12-01',
                monthEnd: '2026-12-31',
                asOfDate: '2026-12-15'
            };

            const render = () => renderToStaticMarkup(
                React.createElement(DashboardHighlights, {
                    subscriptions: [],
                    summary,
                    onCategorySelect: () => {},
                    onHighlightSubscription: () => {}
                })
            );

            await i18n.changeLanguage('en');

            const en = render();
            const enText = en.replace(/<[^>]*>/g, '');

            assert.ok(enText.includes('150.85'));
            assert.ok(enText.includes('30.85'));
            assert.ok(enText.includes('120.00'));
            assert.ok(en.includes('Cost breakdown'));
            assert.ok(en.includes('December'));
            assert.ok(en.includes('role="progressbar"'));
            assert.ok(en.includes('Remaining this month'));

            await i18n.changeLanguage('he');

            const he = render();
            const heText = he.replace(/<[^>]*>/g, '');

            assert.ok(heText.includes('150.85'));
            assert.ok(heText.includes('30.85'));
            assert.ok(heText.includes('120.00'));

            assert.ok(he.includes(
                '\u05e4\u05d9\u05e8\u05d5\u05d8 \u05d4\u05d5\u05e6\u05d0\u05d5\u05ea'
            ));

            assert.doesNotMatch(he, /Cost breakdown|\?{3,}/);

            await i18n.changeLanguage('en');
        } finally {
            await server.close();
        }
    });
});
