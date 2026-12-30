const { test } = require('node:test');
const assert = require('node:assert/strict');

const scheduler = require('../../../src/jobs/scheduler');
const subscriptions = require('../../../src/repositories/subscription.repository');
const products = require('../../../src/repositories/product.repository');
const notifications = require('../../../src/modules/notifications/notification.service');

const now = new Date('2026-12-30T00:00:00Z');

function mockRepositories(t, overrides = {}) {
    for (const method of [
        'findExpiredOffersToTransition',
        'findSubscriptionsDueForRollover',
        'findSubscriptionsBillingBetween',
        'findSubscriptionsOfferEndingBetween'
    ]) {
        t.mock.method(subscriptions, method,
            overrides[method] || (async () => []));
    }

    t.mock.method(products, 'findProductsWarrantyEndingBetween',
        overrides.findProductsWarrantyEndingBetween || (async () => []));
}

test('Successful daily execution reports zero failures', async t => {
    mockRepositories(t);

    const result = await scheduler.runDailyJobs(now);

    assert.equal(result.failedOperations, 0);
});

test('Partial failures are counted without stopping other tasks', async t => {
    mockRepositories(t, {
        findExpiredOffersToTransition: async () => [
            { _id: 'failed-subscription' },
            { _id: 'successful-subscription' }
        ],
        findSubscriptionsDueForRollover: async () => [
            { _id: 'invalid-date', nextBillingDate: 'invalid' }
        ],
        findSubscriptionsOfferEndingBetween: async () => {
            throw new Error('Simulated query failure');
        },
        findProductsWarrantyEndingBetween: async (startDate) => [{
            _id: startDate.toISOString().slice(0, 10),
            userId: 'user-1',
            name: 'Test product',
            warrantyEndDate: startDate
        }]
    });

    t.mock.method(subscriptions, 'transitionExpiredOfferAtomically', async id => {
        if (id === 'failed-subscription') {
            throw new Error('Simulated transition failure');
        }

        return { _id: id };
    });

    t.mock.method(notifications, 'dispatchNotification', async data => {
        if (data.relatedEntityId === '2026-12-31') {
            throw new Error('Simulated notification failure');
        }

        return data;
    });

    const result = await scheduler.runDailyJobs(now);

    assert.equal(result.failedOperations, 4);
    assert.equal(result.offers.transitioned, 1);
    assert.equal(result.notifications.warranty30dAlerts, 1);
    assert.equal(result.notifications.warranty1dAlerts, 0);
});

test('Database failure is reported and remaining jobs continue', async t => {
    mockRepositories(t, {
        findExpiredOffersToTransition: async () => {
            throw new Error('Simulated database failure');
        }
    });

    const result = await scheduler.runDailyJobs(now);

    assert.equal(result.failedOperations, 1);
    assert.equal(result.offers.error, 'Simulated database failure');
    assert.equal(result.rollover.matched, 0);
});
