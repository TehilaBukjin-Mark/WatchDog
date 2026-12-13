import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import mockClient, {
    resetMockStore,
    setMockSubscriptionState
} from '../../src/mocks/mockClient.js';
import {
    filterAndSortSubscriptions,
    buildCategoryChartData,
    buildStatusChartData
} from '../../src/utils/subscriptions.utils.js';

describe('Subscriptions Frontend Logic & Mock API (Issue 3.5)', () => {
    beforeEach(() => {
        resetMockStore();
    });

    it('filters locally by search query, status, category, and shared/personal ownership', async () => {
        const res = await mockClient.get('/subscriptions');
        const subs = res.data.subscriptions;

        const netflixOnly = filterAndSortSubscriptions(subs, { search: 'netf' });
        assert.equal(netflixOnly.length, 1);
        assert.equal(netflixOnly[0].name, 'Netflix');

        const canceledOnly = filterAndSortSubscriptions(subs, { status: 'Canceled' });
        assert.equal(canceledOnly.length, 1);
        assert.equal(canceledOnly[0].name, 'Disney+');

        const sharedOnly = filterAndSortSubscriptions(subs, { ownership: 'SHARED' });
        assert.equal(sharedOnly.length, 1);
        assert.equal(sharedOnly[0].isShared, true);
        assert.equal(sharedOnly[0].personalShare, 23.3);
        assert.equal(sharedOnly[0].totalActivePrice, 69.9);
    });

    it('sorts subscriptions locally by monthly expected ILS cost and by name', async () => {
        const res = await mockClient.get('/subscriptions');
        const subs = res.data.subscriptions;

        const byCostDesc = filterAndSortSubscriptions(subs, {
            sortBy: 'currentMonthExpectedILS',
            sortOrder: 'desc'
        });
        assert.equal(byCostDesc[0].name, 'Adobe Creative Cloud');
        assert.equal(byCostDesc[1].name, 'JetBrains All Products');

        const byNameAsc = filterAndSortSubscriptions(subs, {
            sortBy: 'name',
            sortOrder: 'asc'
        });
        assert.equal(byNameAsc[0].name, 'Adobe Creative Cloud');
    });

    it('computes minimal category and status chart aggregations locally from API fields', async () => {
        const res = await mockClient.get('/subscriptions');
        const subs = res.data.subscriptions;

        const categoryChart = buildCategoryChartData(subs);
        assert.equal(categoryChart[0].category, 'Software');
        assert.equal(categoryChart[0].amountILS, 145.96);

        const statusChart = buildStatusChartData(subs);
        const activeStat = statusChart.find((s) => s.status === 'Active');
        const canceledStat = statusChart.find((s) => s.status === 'Canceled');
        assert.equal(activeStat.count, 3);
        assert.equal(canceledStat.count, 1);
    });

    it('supports full CRUD, Trial/Introductory, yearly installments, Cancel and summary updates in mockClient', async () => {
        const initial = await mockClient.get('/subscriptions');
        assert.equal(initial.meta.summary.totalExpectedILS, 181.16);

        const createdRes = await mockClient.post('/subscriptions', {
            name: '1Password Families',
            category: 'Software',
            price: 60,
            currency: 'ILS',
            frequency: 'yearly',
            installmentsCount: 12,
            originalBillingDate: '2026-12-10T00:00:00.000Z',
            offer: null
        });
        assert.equal(createdRes.success, true);
        assert.equal(createdRes.data.currentMonthExpectedILS, 5);

        const afterCreate = await mockClient.get('/subscriptions');
        assert.equal(afterCreate.meta.summary.totalExpectedILS, 186.16);
        assert.equal(afterCreate.meta.summary.counts.active, 4);

        const updatedRes = await mockClient.put(`/subscriptions/${createdRes.data._id}`, {
            name: '1Password Pro',
            price: 120
        });
        assert.equal(updatedRes.data.name, '1Password Pro');
        assert.equal(updatedRes.data.currentMonthExpectedILS, 10);

        const canceledRes = await mockClient.patch(
            `/subscriptions/${createdRes.data._id}/cancel`
        );
        assert.equal(canceledRes.data.status, 'Canceled');
        assert.equal(canceledRes.data.currentMonthExpectedILS, 0);

        const deletedRes = await mockClient.delete(`/subscriptions/${createdRes.data._id}`);
        assert.deepEqual(deletedRes, {
            success: true,
            message: 'המנוי נמחק בהצלחה'
        });

        const afterDelete = await mockClient.get('/subscriptions');
        assert.equal(afterDelete.meta.summary.totalExpectedILS, 181.16);
    });

    it('supports empty and error state simulations and query params in mockClient', async () => {
        const filtered = await mockClient.get('/subscriptions', {
            params: { status: 'Trial' }
        });
        assert.equal(filtered.data.subscriptions.length, 1);
        assert.equal(filtered.data.subscriptions[0].name, 'Apple TV+');

        setMockSubscriptionState('empty');
        const emptyRes = await mockClient.get('/subscriptions');
        assert.equal(emptyRes.data.subscriptions.length, 0);
        assert.equal(emptyRes.meta.summary.totalExpectedILS, 0);

        setMockSubscriptionState('error');
        await assert.rejects(
            () => mockClient.get('/subscriptions'),
            (err) => err.success === false && err.error.code === 'INTERNAL_SERVER_ERROR'
        );
    });
});