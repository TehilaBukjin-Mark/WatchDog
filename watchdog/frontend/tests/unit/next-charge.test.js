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

describe('Next charge card in English and Hebrew', () => {
    it('uses server amounts, currency and frequency in localized markup', async () => {
        const server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom',
        });
        try {
            const { default: i18n } = await server.ssrLoadModule('/src/i18n/index.js');
            const { default: DashboardHighlights } = await server.ssrLoadModule(
                '/src/components/subscriptions/DashboardHighlights.jsx'
            );
            const date = new Date(Date.now() + 86400000 * 3).toISOString();
            const sub = {
                _id: 'localized-next-charge',
                name: 'NextChargeTest',
                category: 'Software',
                status: 'Introductory',
                currency: 'USD',
                frequency: 'yearly',
                offer: { currency: 'USD', frequency: 'weekly' },
                totalActivePrice: 999,
                personalShare: 499,
                currentMonthExpectedILS: 45,
                acceptedParticipantsCount: 2,
                nextBillingDate: date,
                nextCharge: { date, amount: 15, totalAmount: 30, currency: 'ILS', frequency: 'monthly', installmentsCount: 1 },
            };
            const render = (isShared) => {
                const html = renderToStaticMarkup(React.createElement(DashboardHighlights, {
                    subscriptions: [{ ...sub, isShared }],
                    onViewDetails: () => {},
                    onCategorySelect: () => {},
                }));
                const card = html.match(/<article class="highlight-card highlight-charge"[^>]*>[\s\S]*?<\/article>/)?.[0];
                assert.ok(card);
                return card;
            };

            await i18n.changeLanguage('en');
            assert.match(render(false), /Monthly/);
            assert.match(render(true), /Your share of ₪30\.00/);
            assert.match(render(true), /₪15\.00/);
            assert.doesNotMatch(render(true), /999\.00|499\.00|\$15\.00/);

            await i18n.changeLanguage('he');
            assert.match(render(false), /חודשי/);
            assert.match(render(true), /החלק שלך מתוך/);
            assert.ok(render(true).includes('30.00 ₪'));
            assert.ok(render(true).includes('15.00 ₪'));
            assert.doesNotMatch(render(true), /999\.00|499\.00|Weekly|Monthly/);
            await i18n.changeLanguage('en');
        } finally {
            await server.close();
        }
    });
});
