const { test } = require('node:test');
const assert = require('node:assert/strict');

const scheduler = require('../../../src/jobs/scheduler');
const subscriptions = require('../../../src/repositories/subscription.repository');
const products = require('../../../src/repositories/product.repository');
const { localizeNotification } = require('../../../src/utils/notification-localization');

const now = new Date('2026-12-30T08:00:00Z');

test('Missed reminders use actual dates and stable deduplication keys', async t => {
    const dispatched = [];

    t.mock.method(subscriptions, 'findExpiredOffersToTransition', async () => []);
    t.mock.method(subscriptions, 'findSubscriptionsDueForRollover', async () => []);
    t.mock.method(subscriptions, 'findSubscriptionsOfferEndingBetween', async () => []);

    t.mock.method(subscriptions, 'findSubscriptionsBillingBetween',
        async (start, end, options) => options.includeAllSchedules ? [{
            _id: 'subscription-1',
            ownerUserId: 'user-1',
            name: 'Monthly plan',
            status: 'Active',
            price: 20,
            currency: 'ILS',
            frequency: 'monthly',
            originalBillingDate: new Date('2026-11-30T00:00:00Z'),
            nextBillingDate: new Date('2027-01-30T00:00:00Z'),
            participants: []
        }] : []
    );

    const warranties = [
        ['today', '2026-12-30'],
        ['tomorrow', '2026-12-31'],
        ['missed', '2027-01-27'],
        ['normal', '2027-01-29'],
        ['outside', '2027-01-26']
    ].map(([id, date]) => ({
        _id: id,
        userId: 'user-1',
        name: id,
        warrantyEndDate: new Date(date + 'T00:00:00Z')
    }));

    t.mock.method(products, 'findProductsWarrantyEndingBetween',
        async (start, end) => warranties.filter(item =>
            item.warrantyEndDate >= start &&
            item.warrantyEndDate <= end
        )
    );

    const result = await scheduler.runDailyJobs(now, {
        catchUpFromDay: '2026-12-28',
        dispatch: async data => {
            dispatched.push(data);
            return data;
        }
    });

    assert.equal(result.failedOperations, 0);

    const billing = dispatched.find(n => n.type === 'SubscriptionBilling');

    assert.ok(billing);
    assert.match(billing.message, /scheduled to be billed today/);
    assert.match(billing.message, /ILS 20.00/);
    assert.equal(billing.dedupKey, 'billing:subscription-1:user-1:2026-12-29');

    const missed = dispatched.find(n => n.relatedEntityId === 'missed');

    assert.equal(missed.title, 'Warranty expires in 28 days: missed');
    assert.equal(missed.dedupKey, 'warranty_30d:missed:2026-12-28');

    assert.ok(dispatched.some(n => n.dedupKey === 'warranty_1d:today:2026-12-29'));
    assert.ok(dispatched.some(n => n.dedupKey === 'warranty_1d:tomorrow:2026-12-30'));
    assert.ok(dispatched.some(n => n.dedupKey === 'warranty_30d:normal:2026-12-30'));

    assert.equal(dispatched.some(n => n.relatedEntityId === 'outside'), false);
    assert.equal(dispatched.length, 5);
});

test('No missed days does not query historical billing schedules', async t => {
    t.mock.method(subscriptions, 'findExpiredOffersToTransition', async () => []);
    t.mock.method(subscriptions, 'findSubscriptionsDueForRollover', async () => []);
    t.mock.method(subscriptions, 'findSubscriptionsOfferEndingBetween', async () => []);
    t.mock.method(products, 'findProductsWarrantyEndingBetween', async () => []);

    const billingQuery = t.mock.method(subscriptions, 'findSubscriptionsBillingBetween',
        async () => []
    );

    const result = await scheduler.runDailyJobs(now, {
        catchUpFromDay: '2026-12-30'
    });

    assert.equal(result.failedOperations, 0);
    assert.equal(billingQuery.mock.calls.length, 1);
    assert.equal(
        billingQuery.mock.calls[0].arguments[2].includeAllSchedules,
        undefined
    );
});

test('Late warranty reminder is localized in Hebrew', () => {
    const result = localizeNotification({
        type: 'WarrantyExpiring',
        title: 'Warranty expires in 28 days: Kettle',
        message: 'The warranty for Kettle expires in 28 days (2027-01-27).'
    }, 'he');

    assert.equal(result.title, 'האחריות מסתיימת בעוד 28 ימים: Kettle');
    assert.match(result.message, /בעוד 28 ימים/);
});

test('Recovered billing reminder is localized in Hebrew', () => {
    const result = localizeNotification({
        type: 'SubscriptionBilling',
        title: 'Upcoming subscription billing',
        message: 'Monthly plan is scheduled to be billed today (30/12/2026): ILS 20.00'
    }, 'he');

    assert.match(result.message, /מיועד לחיוב היום/);
    assert.match(result.message, /ILS 20.00/);
});
