import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let SubscriptionTable;
let DashboardHighlights;
let ComingUpTimeline;
let i18n;

const noop = () => {};
const ILS = '\u20AA';

const futureDate = (days) => {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
};

const formattedDate = (value) =>
    new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(new Date(value));

const makeSubscription = (overrides = {}) => ({
    _id: 'test-subscription',
    name: 'Test subscription',
    category: 'Software',
    status: 'Active',
    frequency: 'monthly',
    currency: 'ILS',
    price: 60,
    totalActivePrice: 60,
    personalShare: 60,
    personalShareILS: 60,
    currentMonthExpectedILS: 60,
    installmentsCount: 1,
    originalBillingDate: futureDate(-10),
    nextBillingDate: futureDate(20),
    offer: null,
    isOwner: true,
    isShared: false,
    acceptedParticipantsCount: 0,
    ...overrides
});

const renderTable = (subscriptions, total) =>
    renderToStaticMarkup(
        React.createElement(SubscriptionTable, {
            subscriptions,
            allSubscriptions: subscriptions,
            summary: { totalExpectedILS: total },
            searchQuery: '',
            statusFilter: 'ALL',
            categoryFilter: 'ALL',
            categoryOptions: [{ value: 'ALL', label: 'All categories' }],
            onCategoryChange: () => {},
            ownershipFilter: 'ALL',
            ownershipOptions: [{ value: 'ALL', label: 'All ownership' }],
            onOwnershipChange: () => {},
            sortBy: 'nextBillingDate',
            sortOrder: 'asc',
            onSearchChange: noop,
            onStatusChange: noop,
            onSortChange: noop,
            onResetFilters: noop,
            onViewDetails: noop,
            onEdit: noop,
            onRequestCancel: noop,
            onRequestDelete: noop,
            isMutating: false
        })
    );

const renderHighlights = (subscriptions) =>
    renderToStaticMarkup(
        React.createElement(DashboardHighlights, {
            subscriptions,
            onViewDetails: noop,
            onCategorySelect: noop
        })
    );

const getRow = (html, name) => {
    const rows = html.match(/<tr\b[^>]*>[\s\S]*?<\/tr>/g) || [];
    const row = rows.find((item) => item.includes(name));
    assert.ok(row, `Missing subscription row: ${name}`);
    return row;
};

const getRowPrice = (row) => {
    const match = row.match(
        /<td class="dashboard-table-price"[^>]*>([\s\S]*?)<\/td>/
    );

    assert.ok(match, 'Missing subscription price cell');

    return match[1].replace(/<[^>]*>/g, '').trim();
};

const getChargeCard = (html) => {
    const match = html.match(
        /<article class="highlight-card highlight-charge monthly-cost-card"[^>]*>[\s\S]*?<\/article>/
    );

    assert.ok(match, 'Missing next charge card');
    return match[0];
};

describe('Subscription component rendering (Issue 5.4)', () => {
    before(async () => {
        server = await createServer({
            server: {
                middlewareMode: true,
                hmr: false
            },
            appType: 'custom'
        });

        ({ default: i18n } = await server.ssrLoadModule('/src/i18n/index.js'));

        await i18n.changeLanguage('en');

        SubscriptionTable = (
            await server.ssrLoadModule(
                '/src/components/subscriptions/SubscriptionTable.jsx'
            )
        ).default;

        DashboardHighlights = (
            await server.ssrLoadModule(
                '/src/components/subscriptions/DashboardHighlights.jsx'
            )
        ).default;

        ComingUpTimeline = (
            await server.ssrLoadModule(
                '/src/components/subscriptions/ComingUpTimeline.jsx'
            )
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    const cases = [
        ['Daily', {
            frequency: 'daily',
            totalActivePrice: 10,
            currentMonthExpectedILS: 110
        }, 110, ILS + '10.00'],

        ['Weekly', {
            frequency: 'weekly',
            totalActivePrice: 20,
            currentMonthExpectedILS: 40
        }, 40, ILS + '20.00'],

        ['Monthly', {}, 60, ILS + '60.00'],

        ['Yearly installments', {
            frequency: 'yearly',
            installmentsCount: 12,
            totalActivePrice: 120,
            currentMonthExpectedILS: 10
        }, 10, ILS + '120.00'],

        ['Yearly not due', {
            frequency: 'yearly',
            totalActivePrice: 120,
            currentMonthExpectedILS: 0
        }, 0, ILS + '120.00'],

        ['Canceled', {
            status: 'Canceled',
            totalActivePrice: 20,
            currentMonthExpectedILS: 0
        }, 0, '--'],

        ['USD monthly', {
            currency: 'USD',
            totalActivePrice: 10,
            currentMonthExpectedILS: 36.5
        }, 36.5, '$10.00'],

        ['Shared monthly owner', {
            isShared: true,
            isOwner: true,
            totalActivePrice: 100,
            personalShare: 33.34,
            currentMonthExpectedILS: 33.34
        }, 33.34, ILS + '100.00'],

        ['Shared monthly member', {
            isShared: true,
            isOwner: false,
            totalActivePrice: 100,
            personalShare: 33.34,
            currentMonthExpectedILS: 33.34
        }, 33.34, ILS + '33.34'],

        ['Trial ending this month', {
            status: 'Trial',
            totalActivePrice: 0,
            currentMonthExpectedILS: 90,
            offer: { type: 'freeTrial', endDate: futureDate(5) }
        }, 90, ILS + '0.00'],

        ['Trial ending next month', {
            status: 'Trial',
            totalActivePrice: 0,
            currentMonthExpectedILS: 0,
            offer: { type: 'freeTrial', endDate: futureDate(40) }
        }, 0, ILS + '0.00'],

        ['Introductory', {
            status: 'Introductory',
            totalActivePrice: 20,
            currentMonthExpectedILS: 20,
            offer: {
                type: 'introductoryPrice',
                price: 20,
                currency: 'ILS',
                frequency: 'monthly',
                endDate: futureDate(60)
            }
        }, 20, ILS + '20.00']
    ];

    for (const [name, overrides, expectedMonthly, expectedPrice] of cases) {
        it('renders subscription price and monthly expense separately for ' + name, () => {
            const sub = makeSubscription({ name, ...overrides });
            const html = renderTable([sub], expectedMonthly);
            const row = getRow(html, name);

            assert.match(html, /<th>Price<\/th>/);
            assert.equal(getRowPrice(row), expectedPrice);

            const footer = html.match(
                /<footer class="dashboard-table-footer"[^>]*>[\s\S]*?<strong[^>]*>([\s\S]*?)<\/strong>[\s\S]*?<\/footer>/
            );

            assert.ok(footer, 'Missing monthly summary');
            assert.equal(
                footer[1].trim(),
                ILS + expectedMonthly.toFixed(2)
            );
        });
    }

    it('renders installment date instead of annual renewal', () => {
        const displayDate = value => new Intl.DateTimeFormat('en-US', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
            timeZone: 'UTC',
        }).format(new Date(value));

        const sub = makeSubscription({
            frequency: 'yearly',
            installmentsCount: 12,
            nextInstallmentDate: futureDate(10),
            nextBillingDate: futureDate(365)
        });

        const row = getRow(renderTable([sub], 10), sub.name);

        assert.ok(row.includes(
            displayDate(sub.nextInstallmentDate)
        ));

        assert.ok(!row.includes(
            displayDate(sub.nextBillingDate)
        ));
    });

    it('renders the monthly summary returned by the API', () => {
        const html = renderTable([makeSubscription()], 609.68);

        assert.ok(html.includes('Expected this month'));
        assert.ok(html.includes(`${ILS}609.68`));
    });


    it('shows monthly total, elapsed charges and remaining charges', () => {
        const html = renderToStaticMarkup(
            React.createElement(DashboardHighlights, {
                subscriptions: [],
                summary: {
                    totalExpectedILS: 201.11,
                    paidThroughTodayILS: 101.11,
                    remainingThisMonthILS: 100,
                    monthStart: '2026-12-01',
                    monthEnd: '2026-12-31',
                    asOfDate: '2026-12-15'
                },
                onCategorySelect: noop
            })
        );

        const card = getChargeCard(html);
        const text = card.replace(/<[^>]*>/g, '');

        assert.ok(text.includes(ILS + '201.11'));
        assert.ok(text.includes(ILS + '101.11'));
        assert.ok(text.includes(ILS + '100.00'));
        assert.ok(card.includes('Cost breakdown'));
        assert.ok(card.includes('role="progressbar"'));
        assert.doesNotMatch(card, /in 7 days/);
    });

    it('renders upcoming subscriptions on the timeline', () => {
        const renderTimeline = (subscriptions) => renderToStaticMarkup(
            React.createElement(ComingUpTimeline, { subscriptions, onViewDetails: noop })
        );
        const html = renderTimeline([makeSubscription({ nextBillingDate: futureDate(7) })]);

        // Only today's details are open; the other days are dots.
        assert.ok(html.includes('Nothing due'));
        assert.ok(html.includes(': Test subscription"'));
        assert.ok(!html.includes('coming-up-event'));
        assert.equal(html.match(/class="coming-up-marker/g).length, 2);
        assert.equal(renderTimeline([]).match(/class="coming-up-marker/g).length, 1);
    });









    it('localizes redesigned dashboard, timeline and shared rows without altering the subscription name', async () => {
        const sub = makeSubscription({
            name: 'מנוי Family',
            isShared: true,
            acceptedParticipantsCount: 2,
            nextBillingDate: futureDate(4)
        });
        try {
            await i18n.changeLanguage('he');
            const table = renderTable([sub], 60);
            assert.match(table, /מנוי Family/);
            assert.match(table, /משותף עם משתתף נוסף/);
            assert.match(table, /תוכנה/);
            assert.doesNotMatch(table, /shared with|Software|Next charge|Monthly/);
            const highlights = renderToStaticMarkup(React.createElement(DashboardHighlights, {
                subscriptions: [sub], summary: {
                    totalExpectedILS: 1234.56,
                    paidThroughTodayILS: 234.56,
                    remainingThisMonthILS: 1000,
                    monthStart: '2026-12-01',
                    monthEnd: '2026-12-31',
                    asOfDate: '2026-12-15'
                }, onViewDetails: noop
            }));
            assert.ok(highlights.includes(
                '\u05e4\u05d9\u05e8\u05d5\u05d8 \u05d4\u05d5\u05e6\u05d0\u05d5\u05ea'
            ));
            assert.doesNotMatch(highlights, /\?{3,}/);
            assert.match(highlights.replace(/<[^>]*>/g, ''), /1,234\.56\s\u20AA/);
            assert.doesNotMatch(highlights, /Where |By category|in 4 days/);
            const timeline = renderToStaticMarkup(React.createElement(ComingUpTimeline, {
                subscriptions: [sub], onViewDetails: noop
            }));
            assert.match(timeline, /בקרוב/);
            assert.match(timeline, /שלושת השבועות הקרובים/);
            assert.match(timeline, /התאריך הבא/);
            assert.match(timeline, /מנוי Family/);
            assert.match(timeline, /left:100%/);
            assert.doesNotMatch(timeline, /Coming up|Nothing due|Next date/);
        } finally {
            await i18n.changeLanguage('en');
        }
        assert.match(renderTable([sub], 60), /shared with 1 other/);
        assert.match(renderTable([sub], 60), /מנוי Family/);
    });
});