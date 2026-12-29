import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let SubscriptionTable;
let i18n;

const render = (overrides = {}) => {
    const sub = {
        _id: 'sub-1',
        name: 'Test Plan',
        category: 'Music',
        price: 30,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2027-01-15',
        nextBillingDate: '2027-01-15',
        status: 'Active',
        currentMonthExpectedILS: 30,
        isShared: true,
        isOwner: true,
        acceptedParticipantsCount: 2,
        ...overrides
    };

    return renderToStaticMarkup(
        React.createElement(SubscriptionTable, {
            subscriptions: [sub],
            allSubscriptions: [sub],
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
            highlightedSubscriptionId: null,
            summary: { totalExpectedILS: 30 }
        })
    );
};

const getRoles = html =>
    html.match(/<span class="dashboard-role[^"]*">[\s\S]*?<\/span>/g) || [];

const text = html => html.replace(/<[^>]*>/g, '').trim();

describe('Subscription ownership badges', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom'
        });

        i18n = (
            await server.ssrLoadModule('/src/i18n/index.js')
        ).default;

        SubscriptionTable = (
            await server.ssrLoadModule(
                '/src/components/subscriptions/SubscriptionTable.jsx'
            )
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    for (const language of ['en', 'he']) {
        it('shows the owner badge in ' + language, async () => {
            await i18n.changeLanguage(language);
            const html = render();
            const roles = getRoles(html);

            assert.equal(roles.length, 1);
            assert.match(roles[0], /role-owner/);
            assert.equal(text(roles[0]), i18n.t('details.owner'));
            assert.notEqual(text(roles[0]), 'details.owner');
            assert.match(html, /dashboard-status status-active/);
            assert.match(html, /dashboard-shared-note/);
        });

        it('shows the member badge in ' + language, async () => {
            await i18n.changeLanguage(language);
            const roles = getRoles(render({ isOwner: false }));

            assert.equal(roles.length, 1);
            assert.match(roles[0], /role-member/);
            assert.equal(text(roles[0]), i18n.t('details.member'));
            assert.notEqual(text(roles[0]), 'details.member');
        });
    }

    it('does not show an ownership badge for personal subscriptions', () => {
        const html = render({ isShared: false });

        assert.equal(getRoles(html).length, 0);
        assert.doesNotMatch(html, /dashboard-shared-note/);
    });

    it('preserves ownership and uses the canceled variant', () => {
        for (const isOwner of [true, false]) {
            const html = render({ status: 'Canceled', isOwner });
            const roles = getRoles(html);

            assert.equal(roles.length, 1);
            assert.match(roles[0], /role-canceled/);
            assert.match(roles[0], isOwner ? /role-owner/ : /role-member/);
            assert.match(html, /dashboard-status status-canceled/);
        }
    });
});
