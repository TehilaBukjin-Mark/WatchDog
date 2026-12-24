import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    buildTimeline,
    formatDaysUntil,
    formatShortDate,
    getDaysUntil
} from '../../src/utils/subscriptions.utils.js';

const NOW = new Date('2026-12-24T15:30:00.000Z');

const makeSubscription = (name, date, overrides = {}) => ({
    _id: name,
    name,
    status: 'Active',
    frequency: 'monthly',
    currency: 'ILS',
    totalActivePrice: 20,
    nextBillingDate: date,
    offer: null,
    ...overrides
});

const freeTrial = (endDate) => ({
    status: 'Trial',
    totalActivePrice: 0,
    offer: { type: 'freeTrial', endDate, price: 0, currency: 'ILS' }
});

describe('Coming up timeline', () => {
    it('counts whole UTC days and names the near ones', () => {
        assert.equal(getDaysUntil('2026-12-24', NOW), 0);
        assert.equal(getDaysUntil('2026-12-31', NOW), 7);
        assert.equal(getDaysUntil('2026-12-20', NOW), -4);
        assert.equal(getDaysUntil(null, NOW), null);
        assert.deepEqual([0, 1, 2].map(formatDaysUntil), ['today', 'tomorrow', 'in 2 days']);
        assert.equal(formatShortDate('2027-01-03'), 'Jan 3');
        assert.equal(formatShortDate(null), '—');
    });

    it('always starts with today, even when nothing is due', () => {
        const [today, ...rest] = buildTimeline([], NOW);
        assert.equal(today.day, 0);
        assert.deepEqual(today.events, []);
        assert.deepEqual(rest, []);
    });

    it('keeps only charges of the next three weeks, by date', () => {
        const stops = buildTimeline([
            makeSubscription('Last day', '2027-01-14'),
            makeSubscription('Too late', '2027-01-15'),
            makeSubscription('Past', '2026-12-23'),
            makeSubscription('Canceled', '2026-12-30', { status: 'Canceled' }),
            makeSubscription('Soon', '2026-12-26'),
            makeSubscription('Now', '2026-12-24')
        ], NOW);

        assert.deepEqual(
            stops.map(({ day, events }) => [day, events.map((event) => event.label)]),
            [[0, ['Now']], [2, ['Soon']], [21, ['Last day']]]
        );
    });

    it('shows ending offers, and joins them with a charge on the same day', () => {
        const [, first, second] = buildTimeline([
            makeSubscription('Netflix', '2026-12-31'),
            makeSubscription('Apple TV+', '2026-12-31', freeTrial('2026-12-31')),
            makeSubscription('Notion', '2027-01-03', {
                ...freeTrial('2027-01-03'),
                nextCharge: { date: '2027-01-03', amount: 40, currency: 'USD' }
            })
        ], NOW);

        assert.deepEqual(first.events.map(({ label, amount }) => [label, amount]), [
            ['Netflix', 20],
            ['Apple TV+ trial ends', 0]
        ]);
        assert.deepEqual(
            second.events.map(({ label, amount, currency }) => [label, amount, currency]),
            [['Notion trial ends', 40, 'USD']]
        );
    });
});
