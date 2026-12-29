import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map();
if (typeof globalThis.localStorage === 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        writable: true,
        value: {
            getItem: (key) => (storage.has(key) ? storage.get(key) : null),
            setItem: (key, val) => storage.set(key, String(val)),
            removeItem: (key) => storage.delete(key),
            clear: () => storage.clear()
        }
    });
}

import mockClient, {
    resetMockStore,
    setMockSubscriptionState
} from '../../src/mocks/mockClient.js';
import {
    isValidPriceInput,
    isValidPrice,
    getOfferEndDate,
    SUBSCRIPTION_FREQUENCIES,
    formatCurrency,
    filterAndSortSubscriptions,
    buildCategoryChartData,
    buildStatusChartData
} from '../../src/utils/subscriptions.utils.js';

describe('Subscriptions Frontend Logic & Mock API (Issue 3.5)', () => {
    beforeEach(() => {
        localStorage.clear();
        resetMockStore();
    });

    it('formats valid zero currency values and returns placeholder for missing or invalid amounts', () => {
        assert.equal(formatCurrency(0, 'ILS'), '₪0.00');
        assert.equal(formatCurrency(0, 'USD'), '$0.00');
        assert.equal(formatCurrency(23.3, 'ILS'), '₪23.30');
        assert.equal(formatCurrency(null, 'ILS'), '—');
        assert.equal(formatCurrency(undefined, 'ILS'), '—');
        assert.equal(formatCurrency('', 'ILS'), '—');
        assert.equal(formatCurrency('   ', 'USD'), '—');
        assert.equal(formatCurrency(Number.NaN, 'ILS'), '—');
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
        assert.equal(sharedOnly.length, 2);

        const netflixShared = sharedOnly.find((s) => s.name === 'Netflix');
        assert.ok(netflixShared);
        assert.equal(netflixShared.isShared, true);
        assert.equal(netflixShared.isOwner, true);
        assert.equal(netflixShared.personalShare, 23.3);
        assert.equal(netflixShared.totalActivePrice, 69.9);

        const spotifyShared = sharedOnly.find((s) => s.name === 'Spotify Family');
        assert.ok(spotifyShared);
        assert.equal(spotifyShared.isShared, true);
        assert.equal(spotifyShared.isOwner, false);

        const personalOnly = filterAndSortSubscriptions(subs, { ownership: 'PERSONAL' });
        assert.equal(personalOnly.length, 5);
        assert.ok(personalOnly.every((s) => s.isShared === false));
    });

    it('sorts subscriptions locally and keeps missing billing dates and Canceled items at the bottom', async () => {
        const res = await mockClient.get('/subscriptions');
        const subs = res.data.subscriptions;

        const byCostDesc = filterAndSortSubscriptions(subs, {
            sortBy: 'currentMonthExpectedILS',
            sortOrder: 'desc'
        });
        assert.equal(byCostDesc[0].name, 'Adobe Creative Cloud');
        assert.equal(byCostDesc[1].name, 'JetBrains All Products');
        assert.equal(byCostDesc[byCostDesc.length - 1].name, 'Disney+');

        const byCostAsc = filterAndSortSubscriptions(subs, {
            sortBy: 'currentMonthExpectedILS',
            sortOrder: 'asc'
        });
        assert.equal(byCostAsc[0].name, 'iCloud+ 200GB');
        assert.equal(byCostAsc[byCostAsc.length - 1].name, 'Disney+');

        const byNameAsc = filterAndSortSubscriptions(subs, {
            sortBy: 'name',
            sortOrder: 'asc'
        });
        assert.equal(byNameAsc[0].name, 'Adobe Creative Cloud');
        assert.equal(byNameAsc[byNameAsc.length - 1].name, 'Disney+');

        const edgeItems = [
            { _id: '1', name: 'A-Canceled', status: 'Canceled', nextBillingDate: '2026-01-01T00:00:00.000Z', currentMonthExpectedILS: 0 },
            { _id: '2', name: 'NoDate', status: 'Active', nextBillingDate: null, currentMonthExpectedILS: 20 },
            { _id: '3', name: 'InvalidDate', status: 'Active', nextBillingDate: 'invalid-date', currentMonthExpectedILS: 30 },
            { _id: '4', name: 'Early', status: 'Active', nextBillingDate: '2026-12-10T00:00:00.000Z', currentMonthExpectedILS: 10 },
            { _id: '5', name: 'Late', status: 'Active', nextBillingDate: '2027-01-10T00:00:00.000Z', currentMonthExpectedILS: 40 }
        ];

        const billingAsc = filterAndSortSubscriptions(edgeItems, {
            sortBy: 'nextBillingDate',
            sortOrder: 'asc'
        });
        assert.deepEqual(
            billingAsc.map((s) => s.name),
            ['Early', 'Late', 'NoDate', 'InvalidDate', 'A-Canceled']
        );

        const billingDesc = filterAndSortSubscriptions(edgeItems, {
            sortBy: 'nextBillingDate',
            sortOrder: 'desc'
        });
        assert.deepEqual(
            billingDesc.map((s) => s.name),
            ['Late', 'Early', 'NoDate', 'InvalidDate', 'A-Canceled']
        );
    });

    it('computes minimal category and status chart aggregations locally from API fields', async () => {
        const res = await mockClient.get('/subscriptions');
        const subs = res.data.subscriptions;

        const categoryChart = buildCategoryChartData(subs);
        assert.equal(categoryChart[0].category, 'Software');
        assert.equal(categoryChart[0].amountILS, 145.96);
        assert.ok(categoryChart.some((c) => c.category === 'Music' && c.amountILS === 19.95));

        const statusChart = buildStatusChartData(subs);
        const activeStat = statusChart.find((s) => s.status === 'Active');
        const canceledStat = statusChart.find((s) => s.status === 'Canceled');
        assert.equal(activeStat.count, 4);
        assert.equal(canceledStat.count, 1);
    });

    it('enforces API contract (participants only on :id) and owner permissions on shared subscriptions', async () => {
        const listRes = await mockClient.get('/subscriptions');
        for (const sub of listRes.data.subscriptions) {
            assert.equal(Object.hasOwn(sub, 'participants'), false);
        }

        const memberSharedId = '674f20001122334455667794';
        const detailRes = await mockClient.get(`/subscriptions/${memberSharedId}`);
        assert.equal(detailRes.data.isOwner, false);
        assert.equal(Array.isArray(detailRes.data.participants), true);
        assert.equal(detailRes.data.participants.length, 2);

        await assert.rejects(
            () => mockClient.put(`/subscriptions/${memberSharedId}`, { name: 'Hacked' }),
            (err) => err.status === 403 && err.error.code === 'NOT_SUBSCRIPTION_OWNER'
        );

        await assert.rejects(
            () => mockClient.patch(`/subscriptions/${memberSharedId}/cancel`),
            (err) => err.status === 403 && err.error.code === 'NOT_SUBSCRIPTION_OWNER'
        );

        await assert.rejects(
            () => mockClient.delete(`/subscriptions/${memberSharedId}`),
            (err) => err.status === 403 && err.error.code === 'NOT_SUBSCRIPTION_OWNER'
        );
    });

    it('regression: calculates nextBillingDate from MOCK_REFERENCE_DATE with end-of-month clamping', async () => {
        // Past originalBillingDate on the 31st -> advances past 2026-12-15 to 2026-12-31
        const pastMonthly = await mockClient.post('/subscriptions', {
            name: 'Anchor 31 Monthly',
            category: 'Software',
            price: 30,
            currency: 'ILS',
            frequency: 'monthly',
            originalBillingDate: '2026-01-31T00:00:00.000Z'
        });
        assert.equal(pastMonthly.data.nextBillingDate, '2026-12-31T00:00:00.000Z');

        // Future originalBillingDate stays at that UTC day start
        const futureYearly = await mockClient.post('/subscriptions', {
            name: 'Future Yearly',
            category: 'Cloud',
            price: 100,
            currency: 'ILS',
            frequency: 'yearly',
            originalBillingDate: '2027-03-15T00:00:00.000Z'
        });
        assert.equal(futureYearly.data.nextBillingDate, '2027-03-15T00:00:00.000Z');
        // Not due in Dec 2026 and without installments -> expected this month is 0
        assert.equal(futureYearly.data.currentMonthExpectedILS, 0);
    });

    it('regression: calculates currentMonthExpectedILS for yearly lump-sum, weekly, and installment window', async () => {
        // Yearly lump-sum due in Dec 2026 -> full amount expected this month
        const dueYearly = await mockClient.post('/subscriptions', {
            name: 'Due Yearly',
            category: 'Software',
            price: 120,
            currency: 'ILS',
            frequency: 'yearly',
            installmentsCount: 1,
            originalBillingDate: '2025-12-20T00:00:00.000Z'
        });
        assert.equal(dueYearly.data.nextBillingDate, '2026-12-20T00:00:00.000Z');
        assert.equal(dueYearly.data.currentMonthExpectedILS, 120);

        // Yearly with 3 installments started in Jan 2026 -> Dec 2026 is month 11 (outside 3 installments) -> 0
        const finishedInstallments = await mockClient.post('/subscriptions', {
            name: '3 Installments Jan',
            category: 'Software',
            price: 300,
            currency: 'ILS',
            frequency: 'yearly',
            installmentsCount: 3,
            originalBillingDate: '2026-01-10T00:00:00.000Z'
        });
        assert.equal(finishedInstallments.data.currentMonthExpectedILS, 0);

        // Weekly subscription starting 2026-12-01 -> billed on Dec 1, 8, 15, 22, 29 (5 occurrences)
        const weeklySub = await mockClient.post('/subscriptions', {
            name: 'Weekly News',
            category: 'News',
            price: 10,
            currency: 'ILS',
            frequency: 'weekly',
            originalBillingDate: '2026-12-01T00:00:00.000Z'
        });
        assert.equal(weeklySub.data.nextBillingDate, '2026-12-22T00:00:00.000Z');
        assert.equal(weeklySub.data.currentMonthExpectedILS, 50);
    });

    it('regression: validates offer fields strictly without defaulting durationDays to 14', async () => {
        // Missing both endDate and durationDays -> rejected
        await assert.rejects(
            () =>
                mockClient.post('/subscriptions', {
                    name: 'Bad Offer No End',
                    category: 'Streaming',
                    price: 40,
                    currency: 'ILS',
                    frequency: 'monthly',
                    originalBillingDate: '2026-12-10T00:00:00.000Z',
                    offer: { type: 'freeTrial' }
                }),
            (err) => err.status === 400 && err.error.code === 'VALIDATION_ERROR'
        );

        // Invalid offer type -> rejected
        await assert.rejects(
            () =>
                mockClient.post('/subscriptions', {
                    name: 'Bad Offer Type',
                    category: 'Streaming',
                    price: 40,
                    currency: 'ILS',
                    frequency: 'monthly',
                    originalBillingDate: '2026-12-10T00:00:00.000Z',
                    offer: { type: 'discount50', durationDays: 7 }
                }),
            (err) => err.status === 400 && err.error.code === 'VALIDATION_ERROR'
        );

        // Introductory price without valid non-negative price -> rejected
        await assert.rejects(
            () =>
                mockClient.post('/subscriptions', {
                    name: 'Bad Intro Price',
                    category: 'Streaming',
                    price: 40,
                    currency: 'ILS',
                    frequency: 'monthly',
                    originalBillingDate: '2026-12-10T00:00:00.000Z',
                    offer: { type: 'introductoryPrice', durationDays: 30, price: -5 }
                }),
            (err) => err.status === 400 && err.error.code === 'VALIDATION_ERROR'
        );

        // Valid durationDays -> computes exact endDate
        const validTrial = await mockClient.post('/subscriptions', {
            name: 'Valid 7-Day Trial',
            category: 'Streaming',
            price: 40,
            currency: 'ILS',
            frequency: 'monthly',
            originalBillingDate: '2026-12-14T00:00:00.000Z',
            offer: { type: 'freeTrial', durationDays: 7 }
        });
        assert.equal(validTrial.data.status, 'Trial');
        assert.equal(validTrial.data.offer.endDate, '2026-12-21T00:00:00.000Z');
        assert.equal(validTrial.data.nextBillingDate, '2026-12-21T00:00:00.000Z');
    });

    it('regression: recalculates shareAmount for all participants with owner penny remainder on edit', async () => {
        // Netflix has 3 Accepted participants (Owner Ayala + Dana + Noa)
        const updatedNetflix = await mockClient.put('/subscriptions/674f20001122334455667788', {
            price: 100
        });

        assert.equal(updatedNetflix.data.totalActivePrice, 100);
        assert.equal(updatedNetflix.data.personalShare, 33.34);
        assert.equal(updatedNetflix.data.participants.length, 3);

        const ownerParticipant = updatedNetflix.data.participants.find((p) => p.isOwner);
        const memberParticipants = updatedNetflix.data.participants.filter((p) => !p.isOwner);

        assert.equal(ownerParticipant.shareAmount, 33.34);
        assert.equal(ownerParticipant.paymentStatus, 'Paid');
        assert.equal(memberParticipants[0].shareAmount, 33.33);
        assert.equal(memberParticipants[1].shareAmount, 33.33);
    });

    it('supports full CRUD, Trial/Introductory, yearly installments, Cancel and dynamic summary updates in mockClient', async () => {
        const initial = await mockClient.get('/subscriptions');
        assert.equal(initial.meta.summary.totalExpectedILS, 236.01);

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
        assert.equal(createdRes.data.nextBillingDate, '2027-12-10T00:00:00.000Z');

        const afterCreate = await mockClient.get('/subscriptions');
        assert.equal(afterCreate.meta.summary.totalExpectedILS, 241.01);
        assert.equal(afterCreate.meta.summary.counts.active, 5);

        const updatedRes = await mockClient.put(`/subscriptions/${createdRes.data._id}`, {
            name: '1Password Pro',
            price: 120
        });
        assert.equal(updatedRes.data.name, '1Password Pro');
        assert.equal(updatedRes.data.currentMonthExpectedILS, 10);

        const afterUpdate = await mockClient.get('/subscriptions');
        assert.equal(afterUpdate.meta.summary.totalExpectedILS, 246.01);

        const canceledRes = await mockClient.patch(
            `/subscriptions/${createdRes.data._id}/cancel`
        );
        assert.equal(canceledRes.data.status, 'Canceled');
        assert.equal(canceledRes.data.currentMonthExpectedILS, 0);

        const afterCancel = await mockClient.get('/subscriptions');
        assert.equal(afterCancel.meta.summary.totalExpectedILS, 236.01);
        assert.equal(afterCancel.meta.summary.counts.canceled, 2);

        const deletedRes = await mockClient.delete(`/subscriptions/${createdRes.data._id}`);
        assert.deepEqual(deletedRes, {
            success: true,
            message: 'Subscription deleted successfully'
        });

        const afterDelete = await mockClient.get('/subscriptions');
        assert.equal(afterDelete.meta.summary.totalExpectedILS, 236.01);
        assert.equal(afterDelete.meta.summary.counts.canceled, 1);
    });

    it('supports empty, error state simulations, localStorage reset, and query params in mockClient', async () => {
        const filtered = await mockClient.get('/subscriptions', {
            params: { status: 'Trial' }
        });
        assert.equal(filtered.data.subscriptions.length, 1);
        assert.equal(filtered.data.subscriptions[0].name, 'Apple TV+');

        setMockSubscriptionState('empty');
        const emptyRes = await mockClient.get('/subscriptions');
        assert.equal(emptyRes.data.subscriptions.length, 0);
        assert.equal(emptyRes.meta.summary.totalExpectedILS, 0);

        localStorage.setItem('watchdog_mock_sub_state', 'error');
        await assert.rejects(
            () => mockClient.get('/subscriptions'),
            (err) => err.success === false && err.error.code === 'INTERNAL_SERVER_ERROR'
        );

        // resetMockStore clears both in-memory state and localStorage override
        resetMockStore();
        assert.equal(localStorage.getItem('watchdog_mock_sub_state'), null);
        const restoredRes = await mockClient.get('/subscriptions');
        assert.equal(restoredRes.data.subscriptions.length, 7);
    });
});


describe('Subscription Form Validation', () => {
    it('allows valid price input while typing', () => {
        for (const value of ['', '0', '10', '10.', '10.5', '10.50', '.5', '.']) {
            assert.equal(isValidPriceInput(value), true, value);
        }
    });

    it('blocks negative prices, letters and excessive decimal digits', () => {
        for (const value of ['-', '-10', 'abc', '10.123', '1.2.3', '1e3', '10,50']) {
            assert.equal(isValidPriceInput(value), false, value);
        }
    });

    it('accepts valid non-negative prices on submission', () => {
        for (const value of ['0', '0.00', '10', '10.5', '10.50', '.5']) {
            assert.equal(isValidPrice(value), true, value);
        }
    });

    it('rejects missing, invalid and negative prices on submission', () => {
        for (const value of ['', '.', ' ', '-1', '10.123', 'abc', 'Infinity', '1e3']) {
            assert.equal(isValidPrice(value), false, value);
        }
    });

    it('rejects prices outside the finite numeric range', () => {
        assert.equal(isValidPrice('9'.repeat(400)), false);
    });

    it('calculates a seven-day offer end date', () => {
        const end = getOfferEndDate('2026-12-20', 'durationDays', '7', '');
        assert.equal(end.toISOString(), '2026-12-27T00:00:00.000Z');
    });

    it('calculates offer dates across month and year boundaries', () => {
        const end = getOfferEndDate('2026-12-28', 'durationDays', '7', '');
        assert.equal(end.toISOString(), '2027-01-04T00:00:00.000Z');
    });

    it('handles leap-year offer dates', () => {
        const end = getOfferEndDate('2028-02-28', 'durationDays', '1', '');
        assert.equal(end.toISOString(), '2028-02-29T00:00:00.000Z');
    });

    it('rejects missing and invalid offer durations', () => {
        for (const days of ['', '0', '-1', '1.5', 'abc']) {
            assert.equal(
                getOfferEndDate('2026-12-20', 'durationDays', days, ''),
                null
            );
        }
    });

    it('accepts an explicit offer end date', () => {
        const end = getOfferEndDate('2026-12-20', 'endDate', '', '2026-12-27');
        assert.equal(end.toISOString(), '2026-12-27T00:00:00.000Z');
    });

    it('rejects an offer end date before its start date', () => {
        assert.equal(
            getOfferEndDate('2026-12-20', 'endDate', '', '2026-12-19'),
            null
        );
    });

    it('rejects missing or invalid offer dates', () => {
        assert.equal(getOfferEndDate('', 'durationDays', '7', ''), null);
        assert.equal(getOfferEndDate('invalid', 'durationDays', '7', ''), null);
        assert.equal(getOfferEndDate('2026-12-20', 'endDate', '', ''), null);
        assert.equal(getOfferEndDate('2026-12-20', 'endDate', '', 'invalid'), null);
    });

    it('orders billing frequencies from shortest to longest', () => {
        assert.deepEqual(
            SUBSCRIPTION_FREQUENCIES.map((item) => item.value),
            ['daily', 'weekly', 'monthly', 'yearly', 'biennial']
        );
    });
});


describe('Installment date sorting (Issue 5.4)', () => {
    const items = [
        {
            name: 'Installments',
            status: 'Active',
            nextBillingDate: '2027-12-20',
            nextInstallmentDate: '2027-01-20'
        },
        {
            name: 'Regular',
            status: 'Active',
            nextBillingDate: '2027-02-15'
        },
        {
            name: 'Invalid installment',
            status: 'Active',
            nextBillingDate: '2027-03-15',
            nextInstallmentDate: 'invalid-date'
        },
        {
            name: 'Canceled',
            status: 'Canceled',
            nextBillingDate: '2027-01-01'
        }
    ];

    const sortedNames = (subscriptions, sortOrder) =>
        filterAndSortSubscriptions(subscriptions, {
            sortBy: 'nextBillingDate',
            sortOrder
        }).map((sub) => sub.name);

    it('sorts by the next installment instead of annual renewal', () => {
        assert.deepEqual(sortedNames(items, 'asc'), [
            'Installments',
            'Regular',
            'Invalid installment',
            'Canceled'
        ]);
    });

    it('supports descending installment date sorting', () => {
        assert.deepEqual(sortedNames(items, 'desc'), [
            'Invalid installment',
            'Regular',
            'Installments',
            'Canceled'
        ]);
    });

    it('falls back to billing date for missing or invalid installment dates', () => {
        for (const value of [null, undefined, '', 'invalid-date']) {
            const subscriptions = [
                {
                    name: 'First',
                    status: 'Active',
                    nextBillingDate: '2027-01-01',
                    nextInstallmentDate: value
                },
                {
                    name: 'Second',
                    status: 'Active',
                    nextBillingDate: '2027-02-01'
                }
            ];

            assert.deepEqual(sortedNames(subscriptions, 'asc'), [
                'First',
                'Second'
            ]);
        }
    });

    it('keeps canceled subscriptions last even with an earlier installment', () => {
        const subscriptions = [
            ...items.slice(0, 3),
            {
                name: 'Canceled',
                status: 'Canceled',
                nextInstallmentDate: '2026-01-01',
                nextBillingDate: '2026-12-01'
            }
        ];

        for (const order of ['asc', 'desc']) {
            assert.equal(
                sortedNames(subscriptions, order).at(-1),
                'Canceled'
            );
        }
    });
});
