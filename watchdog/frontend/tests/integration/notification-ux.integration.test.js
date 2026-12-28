import assert from 'node:assert/strict';
import { before, after, beforeEach, afterEach, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import reactPlugin from '@vitejs/plugin-react';
import { JSDOM } from 'jsdom';
import { act, createElement as h, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createServer } from 'vite';
import {
    mockNotificationTesterPendingSubscription,
    mockProductsResponse,
    mockSubscriptionsResponse,
} from '../../src/mocks/mockData.js';

let vite;
let apiClient;
let AppLayout;
let NotificationsPage;
let ProductsPage;
let SubscriptionsPage;
let AuthContext;
let i18n;
let createMemoryRouter;
let RouterProvider;
let dom;
let root;
let scrolled;
const globalDescriptors = new Map();

before(async () => {
    const routerEntry = fileURLToPath(import.meta.resolve('react-router-dom'));
    vite = await createServer({
        root: fileURLToPath(new URL('../..', import.meta.url)),
        configFile: false,
        envFile: false,
        plugins: [reactPlugin()],
        server: { middlewareMode: true, hmr: false, watch: null },
        // Keep the test router and page hooks on the same React Router modules.
        resolve: { alias: [
            { find: /^react-router-dom$/, replacement: routerEntry },
            { find: /^react-router$/, replacement: fileURLToPath(import.meta.resolve('react-router')) },
            { find: /^react-router\/dom$/, replacement: fileURLToPath(import.meta.resolve('react-router/dom')) },
        ] },
    });
    ({ createMemoryRouter, RouterProvider } = await vite.ssrLoadModule(routerEntry));
    ({ default: i18n } = await vite.ssrLoadModule('/src/i18n/index.js'));
    await i18n.changeLanguage('en');
    ({ default: apiClient } = await vite.ssrLoadModule('/src/api/apiClient.js'));
    ({ default: AppLayout } = await vite.ssrLoadModule('/src/components/layout/AppLayout.jsx'));
    ({ default: NotificationsPage } = await vite.ssrLoadModule('/src/pages/NotificationsPage.jsx'));
    ({ default: ProductsPage } = await vite.ssrLoadModule('/src/pages/ProductsPage.jsx'));
    ({ default: SubscriptionsPage } = await vite.ssrLoadModule('/src/pages/subscriptions/SubscriptionsPage.jsx'));
    ({ AuthContext } = await vite.ssrLoadModule('/src/context/AuthContext.jsx'));
});

after(async () => {
    await vite?.close();
});

beforeEach(() => {
    dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
    const globals = {
        window: dom.window,
        document: dom.window.document,
        localStorage: dom.window.localStorage,
        CustomEvent: dom.window.CustomEvent,
        IS_REACT_ACT_ENVIRONMENT: true,
    };
    for (const [name, value] of Object.entries(globals)) {
        globalDescriptors.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }

    scrolled = [];
    dom.window.HTMLElement.prototype.getClientRects = () => [{}];
    dom.window.HTMLElement.prototype.scrollIntoView = function (options) {
        scrolled.push({ element: this, options });
    };
    root = createRoot(document.getElementById('root'));
});

afterEach(async () => {
    await act(async () => root?.unmount());
    dom?.window.close();
    for (const [name, descriptor] of globalDescriptors) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete globalThis[name];
    }
    globalDescriptors.clear();
});

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((complete, fail) => {
        resolve = complete;
        reject = fail;
    });
    return { promise, resolve, reject };
}

function notificationFor(entityType, entityId) {
    return {
        _id: 'notification-1',
        type: entityType === 'Product' ? 'WarrantyExpiring' : 'SubscriptionBilling',
        title: 'Upcoming reminder',
        message: 'A reminder for your item.',
        relatedEntityType: entityType,
        relatedEntityId: entityId,
        canNavigate: true,
        isRead: false,
        createdAt: new Date().toISOString(),
    };
}

async function renderNotifications({
    notification,
    requests,
    responses = {},
    user = {},
    withLayout = false,
    expectCards = true,
}) {
    apiClient.defaults.adapter = async (config) => {
        const key = `${config.method} ${config.url}`;
        requests.push(key);
        let data;
        if (Object.hasOwn(responses, key)) {
            const response = responses[key];
            data = await (typeof response === 'function' ? response(config) : response);
        } else if (key === 'get /notifications') {
            data = { data: { notifications: [notification] }, meta: { unreadCount: 1 } };
        } else {
            throw new Error(`Unexpected request: ${key}`);
        }
        return { status: 200, config, data };
    };

    const router = createMemoryRouter([
        { path: '/notifications', element: withLayout ? h(AppLayout, null, h(NotificationsPage)) : h(NotificationsPage) },
        { path: '/products', element: h(ProductsPage) },
        { path: '/subscriptions', element: h(SubscriptionsPage) },
    ], { initialEntries: ['/notifications'] });
    await act(async () => {
        root.render(h(StrictMode, null,
            h(AuthContext.Provider, { value: { user } },
                h(RouterProvider, { router })
            )
        ));
    });
    if (expectCards) {
        assert.ok(document.querySelector('.wd-notification-card'), document.body.textContent);
    }
    return router;
}

function apiError(status, code, message) {
    const error = new Error(message);
    error.response = { status, data: { success: false, error: { code, message, details: [] } } };
    return error;
}

function buttonByText(text) {
    return [...document.querySelectorAll('button')].find((button) => button.textContent.trim() === text);
}

function click(element) {
    assert.ok(element, 'Expected a clickable element');
    element.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
}

it('switches the rendered card to read while the PATCH is still pending', async () => {
    const patch = deferred();
    const requests = [];
    await renderNotifications({
        notification: notificationFor('Product', 12),
        requests,
        responses: { 'patch /notifications/notification-1/read': patch.promise },
    });

    const card = document.querySelector('.wd-notification-card');
    assert.ok(card.classList.contains('wd-notification-card--unread'));
    await act(async () => click(card.querySelector('h3')));
    assert.ok(card.classList.contains('wd-notification-card--read'));
    assert.ok(!card.classList.contains('wd-notification-card--unread'));

    await act(async () => click(card));
    assert.equal(requests.filter((request) => request.startsWith('patch')).length, 1);
    await act(async () => patch.resolve({ data: { notification: { isRead: true } } }));
});

it('offers the matching read toggle on every card and leaves their body click one-way', async () => {
    const read = { ...notificationFor('Product', 12), isRead: true };
    const unread = { ...notificationFor('Subscription', 42), _id: 'notification-2' };
    const requests = [];
    await renderNotifications({
        requests,
        responses: {
            'get /notifications': { data: { notifications: [read, unread] }, meta: { unreadCount: 1 } },
        },
    });

    const readCard = document.querySelector(`[data-notification-id="${read._id}"]`);
    const unreadCard = document.querySelector(`[data-notification-id="${unread._id}"]`);
    assert.ok(readCard);
    assert.ok(unreadCard);
    const selector = 'button[aria-label="Mark as unread"]';
    assert.equal(readCard.querySelector(selector)?.title, 'Mark as unread');
    assert.equal(unreadCard.querySelector(selector), null);
    const readSelector = 'button[aria-label="Mark as read"]';
    assert.equal(unreadCard.querySelector(readSelector)?.title, 'Mark as read');
    assert.equal(readCard.querySelector(readSelector), null);
    await act(async () => click(readCard.querySelector('h3')));
    assert.ok(readCard.classList.contains('wd-notification-card--read'));
    assert.ok(requests.every((request) => !request.startsWith('patch')));
});

it('marks an unread card as read from its button', async () => {
    const requests = [];
    await renderNotifications({
        notification: notificationFor('Product', 12),
        requests,
        responses: { 'patch /notifications/notification-1/read': { success: true } },
    });

    await act(async () => click(document.querySelector('button[aria-label="Mark as read"]')));
    assert.ok(document.querySelector('.wd-notification-card--read'));
    assert.equal(requests.filter((request) => request === 'patch /notifications/notification-1/read').length, 1);
});

it('shows only read or only unread notifications and combines with the category', async () => {
    const read = { ...notificationFor('Product', 12), _id: 'n-read', isRead: true };
    const unread = { ...notificationFor('Subscription', 42), _id: 'n-unread' };
    await renderNotifications({
        requests: [],
        responses: {
            'get /notifications': { data: { notifications: [read, unread] }, meta: { unreadCount: 1 } },
        },
    });
    const shownIds = () => [...document.querySelectorAll('.wd-notification-card')]
        .map((card) => card.dataset.notificationId).sort();
    const press = (text) => act(async () => click(buttonByText(text)));

    await press('Read');
    assert.deepEqual(shownIds(), ['n-read']);
    assert.equal(buttonByText('Read').getAttribute('aria-pressed'), 'true');
    await press('Unread');
    assert.deepEqual(shownIds(), ['n-unread']);
    await press('Unread');
    assert.deepEqual(shownIds(), ['n-read', 'n-unread']);

    await press('Unread');
    await press('Products & Warranties');
    assert.deepEqual(shownIds(), []);
    assert.match(document.body.textContent, /No unread notifications\./);
    await press('All');
    assert.deepEqual(shownIds(), ['n-read', 'n-unread']);
});

it('marks a card unread immediately, restores the badge, and shows the saved value after reload', async () => {
    const patch = deferred();
    const requests = [];
    let saved = { ...notificationFor('Product', 12), isRead: true };
    const options = {
        requests,
        withLayout: true,
        responses: {
            'get /notifications': () => ({
                data: { notifications: [saved] },
                meta: { unreadCount: saved.isRead ? 0 : 1 },
            }),
            'patch /notifications/notification-1/read': ({ data }) => {
                assert.deepEqual(JSON.parse(data), { isRead: false });
                return patch.promise;
            },
        },
    };
    await renderNotifications(options);
    const selector = 'button[aria-label="Mark as unread"]';
    const bulkButton = () => [...document.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'Mark all as read');
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.equal(bulkButton().disabled, true);

    await act(async () => {
        const button = document.querySelector(selector);
        click(button);
        click(button);
    });
    const card = document.querySelector('.wd-notification-card');
    assert.ok(card.classList.contains('wd-notification-card--unread'));
    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.equal(card.querySelector(selector), null);
    assert.equal(bulkButton().disabled, false);
    assert.equal(requests.filter((request) => request.startsWith('patch')).length, 1);

    saved = { ...saved, isRead: false };
    await act(async () => patch.resolve({ data: { notification: saved }, meta: { unreadCount: 1 } }));
    await act(async () => root.unmount());
    root = createRoot(document.getElementById('root'));
    await renderNotifications(options);
    assert.ok(document.querySelector('.wd-notification-card--unread'));
    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.equal(bulkButton().disabled, false);
});

it('restores a read card and the badge count when the unread request fails', async () => {
    const patch = deferred();
    await renderNotifications({
        requests: [],
        withLayout: true,
        responses: {
            'get /notifications': {
                data: { notifications: [{ ...notificationFor('Product', 12), isRead: true }] },
                meta: { unreadCount: 0 },
            },
            'patch /notifications/notification-1/read': patch.promise,
        },
    });
    await act(async () => click(document.querySelector('button[aria-label="Mark as unread"]')));
    await act(async () => patch.reject(new Error('Read request failed')));

    assert.ok(document.querySelector('.wd-notification-card--read'));
    assert.ok(document.querySelector('button[aria-label="Mark as unread"]'));
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.ok(document.querySelector('.toast--error'));
});

it('sends a bulk read after an earlier unread write has settled', async () => {
    const unread = deferred();
    const bulk = deferred();
    const requests = [];
    await renderNotifications({
        requests,
        responses: {
            'get /notifications': {
                data: { notifications: [{ ...notificationFor('Product', 12), isRead: true }] },
                meta: { unreadCount: 0 },
            },
            'patch /notifications/notification-1/read': unread.promise,
            'patch /notifications/read-all': bulk.promise,
        },
    });

    await act(async () => click(document.querySelector('button[aria-label="Mark as unread"]')));
    const markAll = [...document.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'Mark all as read');
    await act(async () => click(markAll));
    assert.ok(document.querySelector('.wd-notification-card--read'));
    assert.ok(!requests.includes('patch /notifications/read-all'));

    await act(async () => unread.resolve({ data: { notification: { isRead: false } } }));
    assert.ok(requests.includes('patch /notifications/read-all'));
    await act(async () => bulk.resolve({ message: 'All notifications marked as read' }));
    assert.ok(document.querySelector('.wd-notification-card--read'));
    assert.equal(markAll.disabled, true);
});

it('optimistically marks all cards as read, clears the badge and restores the saved state on reload', async () => {
    const patch = deferred();
    const requests = [];
    const first = notificationFor('Product', 12);
    const second = { ...notificationFor('Subscription', 42), _id: 'notification-2' };
    let serverNotifications = [first, second];
    const options = {
        requests,
        withLayout: true,
        responses: {
            'get /notifications': () => ({
                data: { notifications: serverNotifications },
                meta: { unreadCount: serverNotifications.filter((item) => !item.isRead).length },
            }),
            'patch /notifications/read-all': () => patch.promise,
        },
    };
    await renderNotifications(options);
    const getButton = () => [...document.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'Mark all as read');

    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.equal(getButton().disabled, false);
    await act(async () => click(getButton()));
    assert.equal(requests.filter((request) => request === 'patch /notifications/read-all').length, 1);
    assert.equal(document.querySelectorAll('.wd-notification-card--read').length, 2);
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.equal(getButton().disabled, true);

    serverNotifications = serverNotifications.map((item) => ({ ...item, isRead: true }));
    await act(async () => patch.resolve({
        message: 'All notifications marked as read',
        data: { modifiedCount: 2 },
        meta: { unreadCount: 0 },
    }));
    assert.equal(getButton().disabled, true);

    await act(async () => root.unmount());
    root = createRoot(document.getElementById('root'));
    await renderNotifications(options);
    assert.equal(document.querySelectorAll('.wd-notification-card--read').length, 2);
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.equal(getButton().disabled, true);
});

it('waits for the read request before navigating and restores unread state on failure', async () => {
    const patch = deferred();
    const router = await renderNotifications({
        notification: notificationFor('Product', 12),
        requests: [],
        withLayout: true,
        responses: { 'patch /notifications/notification-1/read': patch.promise },
    });
    const view = [...document.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'View product');
    await act(async () => click(view));
    assert.equal(router.state.location.pathname, '/notifications');
    assert.ok(document.querySelector('.wd-notification-card--read'));

    await act(async () => patch.reject(new Error('Read request failed')));
    assert.match(document.querySelector('.toast--error').textContent, /Unable to connect to the server/);
    assert.ok(document.querySelector('.wd-notification-card--unread'));
    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.equal(router.state.location.pathname, '/notifications');
});

it('rolls back a failed bulk read without undoing a successful overlapping single read', async () => {
    const single = deferred();
    const bulk = deferred();
    const first = notificationFor('Product', 12);
    const second = { ...notificationFor('Subscription', 42), _id: 'notification-2' };
    await renderNotifications({
        requests: [],
        withLayout: true,
        responses: {
            'get /notifications': { data: { notifications: [first, second] }, meta: { unreadCount: 2 } },
            'patch /notifications/notification-1/read': single.promise,
            'patch /notifications/read-all': bulk.promise,
        },
    });

    const firstCard = document.querySelector(`[data-notification-id="${first._id}"]`);
    const secondCard = document.querySelector(`[data-notification-id="${second._id}"]`);
    assert.ok(firstCard);
    assert.ok(secondCard);
    const markAll = [...document.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'Mark all as read');
    await act(async () => click(firstCard));
    await act(async () => click(markAll));
    await act(async () => single.resolve({ success: true }));
    await act(async () => bulk.reject(new Error('Read request failed')));

    assert.ok(firstCard.classList.contains('wd-notification-card--read'));
    assert.ok(secondCard.classList.contains('wd-notification-card--unread'));
    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.ok(document.querySelector('.toast--error'));
    assert.equal(markAll.disabled, false);
});

for (const scenario of [
    {
        entityType: 'Product',
        path: '/products',
        itemsKey: 'products',
        attribute: 'data-product-id',
        highlightClass: 'product-card--notification-highlight',
        item: mockProductsResponse.data.products[0],
    },
    {
        entityType: 'Subscription',
        path: '/subscriptions',
        itemsKey: 'subscriptions',
        attribute: 'data-subscription-id',
        highlightClass: 'dashboard-row-notification-highlight',
        item: mockSubscriptionsResponse.data.subscriptions[0],
    },
]) {
    it(`highlights the loaded ${scenario.entityType.toLowerCase()} until a document click`, async (t) => {
        const list = deferred();
        const requests = [];
        const router = await renderNotifications({
            notification: notificationFor(scenario.entityType, 42),
            requests,
            responses: {
                [`get ${scenario.path}`]: list.promise,
                'patch /notifications/notification-1/read': { success: true },
            },
        });
        t.mock.timers.enable({ apis: ['setTimeout'] });

        const view = [...document.querySelectorAll('button')]
            .find((button) => button.textContent.trim() === `View ${scenario.entityType.toLowerCase()}`);
        await act(async () => click(view));
        assert.ok(requests.includes('patch /notifications/notification-1/read'));
        assert.equal(router.state.location.pathname, scenario.path);
        assert.equal(router.state.location.state, null);
        assert.equal(scrolled.length, 0);

        await act(async () => list.resolve({
            data: { [scenario.itemsKey]: [{ ...scenario.item, id: '42' }] },
        }));
        const target = document.querySelector(`[${scenario.attribute}="42"]`);
        assert.ok(target?.classList.contains(scenario.highlightClass));
        assert.deepEqual(scrolled, [{
            element: target,
            options: { behavior: 'auto', block: 'center' },
        }]);
        assert.equal(document.querySelector('[role="dialog"]'), null);
        assert.ok(!requests.includes(`get ${scenario.path}/42`));
        assert.ok(!requests.includes(`get ${scenario.path}/${scenario.item._id}`));

        await act(async () => t.mock.timers.tick(10_000));
        assert.ok(target.classList.contains(scenario.highlightClass));

        const outside = document.createElement('button');
        outside.addEventListener('click', (event) => event.stopPropagation());
        document.body.append(outside);
        await act(async () => click(outside));
        assert.ok(!target.classList.contains(scenario.highlightClass));
        assert.equal(document.querySelector('[role="dialog"]'), null);
        assert.equal(scrolled.length, 1);
    });
}

it('reveals a subscription hidden by search and consumes only the notification trigger', async () => {
    const subscription = mockSubscriptionsResponse.data.subscriptions[0];
    const router = await renderNotifications({
        notification: notificationFor('Subscription', subscription._id),
        requests: [],
        responses: {
            'get /subscriptions': { data: { subscriptions: [subscription] } },
        },
    });

    await act(async () => {
        await router.navigate('/subscriptions?q=does-not-match&section=billing');
    });
    assert.equal(document.querySelector('[data-subscription-id]'), null);
    await act(async () => {
        await router.navigate('/subscriptions?q=does-not-match&section=billing', {
            state: {
                notificationTarget: { entityType: 'Subscription', entityId: subscription._id },
                source: 'test',
            },
        });
    });

    assert.equal(document.querySelector('.dashboard-row-notification-highlight')?.dataset.subscriptionId,
        subscription._id);
    assert.equal(router.state.location.search, '?section=billing');
    assert.deepEqual(router.state.location.state, { source: 'test' });
});

it('shows an unlisted pending invitation as a target without opening details', async () => {
    const invitation = mockNotificationTesterPendingSubscription;
    const pending = invitation.participants.find((participant) => participant.invitationStatus === 'Pending');
    await renderNotifications({
        notification: notificationFor('Subscription', invitation._id),
        user: { _id: pending.userId },
        requests: [],
        responses: {
            'get /subscriptions': { data: { subscriptions: [] } },
            [`get /subscriptions/${invitation._id}`]: { data: invitation },
            'patch /notifications/notification-1/read': { success: true },
        },
    });

    const view = [...document.querySelectorAll('button')]
        .find((button) => button.textContent.trim() === 'View subscription');
    await act(async () => click(view));
    const target = document.querySelector('.dashboard-invitation-highlight');
    assert.equal(target?.dataset.subscriptionId, invitation._id);
    assert.equal(scrolled[0]?.element, target);
    assert.equal(document.querySelector('[role="dialog"]'), null);
    await act(async () => click(target.querySelector('button')));
    assert.match(document.querySelector('[role="dialog"]').textContent, /Accept Invitation/);
});

it('shows the loading skeleton and then an empty state without unread indicators', async () => {
    const list = deferred();
    await renderNotifications({
        requests: [],
        withLayout: true,
        expectCards: false,
        responses: { 'get /notifications': () => list.promise },
    });

    assert.ok(document.querySelector('.wd-notification-loading'));
    assert.equal(buttonByText('Mark all as read').disabled, true);

    await act(async () => list.resolve({
        success: true,
        data: { notifications: [] },
        meta: { totalCount: 0, unreadCount: 0 },
    }));
    assert.equal(document.querySelector('.wd-notification-loading'), null);
    assert.match(document.body.textContent, /No new notifications/);
    assert.equal(document.querySelector('.wd-notification-card'), null);
    assert.equal(buttonByText('Mark all as read').disabled, true);
    assert.ok(![...document.querySelectorAll('button')].some((button) => /Clear all/.test(button.textContent)));
    assert.equal(document.querySelector('.floating-notification-dot'), null);
});

it('shows a load error and recovers with Try Again', async () => {
    let serverAvailable = false;
    await renderNotifications({
        requests: [],
        expectCards: false,
        responses: {
            'get /notifications': () => {
                if (!serverAvailable) {
                    throw apiError(500, 'INTERNAL_SERVER_ERROR', 'Notifications are temporarily unavailable');
                }
                return { data: { notifications: [notificationFor('Product', 12)] }, meta: { unreadCount: 1 } };
            },
        },
    });

    assert.match(document.body.textContent, /Failed to load notifications/);
    assert.equal(document.querySelector('.wd-notification-card'), null);
    assert.equal(buttonByText('Mark all as read').disabled, true);

    serverAvailable = true;
    await act(async () => click(buttonByText('Try Again')));
    assert.ok(document.querySelector('.wd-notification-card--unread'));
    assert.doesNotMatch(document.body.textContent, /Failed to load notifications/);
});

it('renders all five notification types grouped by category in server order with matching view actions', async () => {
    const createdAt = (minutesAgo) => new Date(Date.now() - minutesAgo * 60_000).toISOString();
    const notifications = [
        { ...notificationFor('Subscription', 'sub-billing'), _id: 'n-billing', type: 'SubscriptionBilling', title: 'Billing tomorrow', createdAt: createdAt(1), emailSent: true },
        { ...notificationFor('Subscription', 'sub-offer'), _id: 'n-offer', type: 'OfferEnding', title: 'Offer ends tomorrow', createdAt: createdAt(2) },
        { ...notificationFor('Product', 'product-1'), _id: 'n-warranty', type: 'WarrantyExpiring', title: 'Warranty expires soon', createdAt: createdAt(3) },
        { ...notificationFor('Subscription', 'sub-invite'), _id: 'n-invite', type: 'SharedInvite', title: 'Shared subscription invitation', createdAt: createdAt(4) },
        { ...notificationFor('Subscription', 'sub-removed'), _id: 'n-removed', type: 'SharedUpdate', title: 'Removed from shared subscription', createdAt: createdAt(5), canNavigate: false, isRead: true },
    ];
    await renderNotifications({
        requests: [],
        responses: { 'get /notifications': { data: { notifications }, meta: { totalCount: 5, unreadCount: 4 } } },
    });

    const cards = [...document.querySelectorAll('.wd-notification-card')];
    const groups = [...document.querySelectorAll('.wd-notification-group')];
    assert.equal(groups.length, 2);

    assert.equal(groups[0].querySelector('h2').textContent, 'Subscriptions & Billing');
    assert.equal(groups[1].querySelector('h2').textContent, 'Products & Warranties');

    assert.deepEqual(
        [...groups[0].querySelectorAll('.wd-notification-card h3')].map((title) => title.textContent),
        notifications.filter((item) => item.relatedEntityType === 'Subscription').map((item) => item.title)
    );

    assert.deepEqual(
        [...groups[1].querySelectorAll('.wd-notification-card h3')].map((title) => title.textContent),
        notifications.filter((item) => item.relatedEntityType === 'Product').map((item) => item.title)
    );

    assert.equal(cards.length, notifications.length);
    const viewLabels = cards.map((card) => [...card.querySelectorAll('button')]
        .map((button) => button.textContent.trim())
        .find((label) => label.startsWith('View')) ?? null);
    assert.deepEqual(viewLabels, ['View subscription', 'View subscription', 'View subscription', null, 'View product']);
    assert.match(cards[0].textContent, /Sent by Email/);
    assert.doesNotMatch(cards[1].textContent, /Sent by Email/);
    assert.equal(document.querySelectorAll('.wd-notification-card--unread').length, 4);
    assert.ok(document.querySelector('[data-notification-id="n-removed"]').classList.contains('wd-notification-card--read'));
});

it('categorizes a warranty notification without a related entity under products', async () => {
    const warranty = {
        ...notificationFor('Product', null),
        relatedEntityType: null,
        relatedEntityId: null,
        canNavigate: false,
    };
    await renderNotifications({
        requests: [],
        responses: { 'get /notifications': { data: { notifications: [warranty] }, meta: { unreadCount: 1 } } },
    });

    assert.equal(
        document.querySelector('.wd-notification-card').closest('.wd-notification-group').querySelector('h2').textContent,
        'Products & Warranties'
    );
    await act(async () => click(buttonByText('Products & Warranties')));
    assert.equal(document.querySelectorAll('.wd-notification-card').length, 1);
    await act(async () => click(buttonByText('Subscriptions & Billing')));
    assert.equal(document.querySelector('.wd-notification-card'), null);
});

it('hides the global dot as soon as the last unread card is clicked', async () => {
    const patch = deferred();
    await renderNotifications({
        notification: notificationFor('Product', 12),
        requests: [],
        withLayout: true,
        responses: { 'patch /notifications/notification-1/read': patch.promise },
    });

    assert.ok(document.querySelector('.floating-notification-dot'));
    await act(async () => click(document.querySelector('.wd-notification-card')));
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    await act(async () => patch.resolve({ success: true, data: { notification: { isRead: true } }, meta: { unreadCount: 0 } }));
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.ok(document.querySelector('.wd-notification-card--read'));
});

it('deletes a single unread card without marking it read and clears the badge', async () => {
    const requests = [];
    const unread = notificationFor('Product', 12);
    const read = { ...notificationFor('Subscription', 42), _id: 'notification-2', title: 'Read reminder', isRead: true };
    let serverNotifications = [unread, read];
    await renderNotifications({
        requests,
        withLayout: true,
        responses: {
            'get /notifications': () => ({
                data: { notifications: serverNotifications },
                meta: { unreadCount: serverNotifications.filter((item) => !item.isRead).length },
            }),
            'delete /notifications/notification-1': () => {
                serverNotifications = serverNotifications.filter((item) => item._id !== unread._id);
                return { success: true, message: 'Notification deleted' };
            },
        },
    });

    assert.ok(document.querySelector('.floating-notification-dot'));
    await act(async () => click(document.querySelector(`button[aria-label="Delete Notification: ${unread.title}"]`)));
    assert.ok(document.querySelector('[role="dialog"]').textContent.includes(unread.title));
    assert.ok(requests.every((request) => !request.startsWith('delete')));

    await act(async () => click(buttonByText('Yes, Delete')));
    assert.equal(document.querySelector('[role="dialog"]'), null);

    assert.ok(requests.every((request) => !request.startsWith('patch')));
    assert.deepEqual(
        [...document.querySelectorAll('.wd-notification-card h3')].map((title) => title.textContent),
        [read.title]
    );
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.match(document.querySelector('.toast').textContent, /Notification deleted/);
});

it('keeps the card and the badge when deleting a notification fails', async () => {
    const requests = [];
    await renderNotifications({
        notification: notificationFor('Product', 12),
        requests,
        withLayout: true,
        responses: {
            'delete /notifications/notification-1': () => {
                throw apiError(500, 'INTERNAL_SERVER_ERROR', 'Delete failed on the server');
            },
        },
    });

    await act(async () => click(document.querySelector('button[aria-label^="Delete Notification"]')));
    await act(async () => click(buttonByText('Yes, Delete')));

    assert.ok(document.querySelector('.wd-notification-card--unread'));
    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.ok(document.querySelector('.toast--error'));
    assert.ok(requests.every((request) => !request.startsWith('patch')));
});

it('clears all notifications after confirmation and hides the badge', async () => {
    const requests = [];
    let serverNotifications = [
        notificationFor('Product', 12),
        { ...notificationFor('Subscription', 42), _id: 'notification-2' },
    ];
    await renderNotifications({
        requests,
        withLayout: true,
        responses: {
            'get /notifications': () => ({
                data: { notifications: serverNotifications },
                meta: { unreadCount: serverNotifications.length },
            }),
            'delete /notifications': () => {
                const deletedCount = serverNotifications.length;
                serverNotifications = [];
                return { success: true, message: 'All notifications deleted', data: { deletedCount } };
            },
        },
    });

    await act(async () => click(buttonByText('Clear all')));
    assert.match(document.querySelector('[role="dialog"]').textContent, /permanently delete all 2 notifications/);
    assert.ok(!requests.includes('delete /notifications'));

    await act(async () => click(buttonByText('Yes, Clear All')));
    assert.ok(requests.includes('delete /notifications'));
    assert.equal(document.querySelector('.wd-notification-card'), null);
    assert.match(document.body.textContent, /No new notifications/);
    assert.equal(document.querySelector('.floating-notification-dot'), null);
    assert.equal(buttonByText('Mark all as read').disabled, true);
});

for (const scenario of [
    { entityType: 'Subscription', status: 403, code: 'FORBIDDEN', message: 'You do not have access to this subscription' },
    { entityType: 'Subscription', status: 404, code: 'RESOURCE_NOT_FOUND', message: 'Subscription not found' },
]) {
    it(`handles a stale subscription target that returns ${scenario.status} without crashing`, async (t) => {
        const errorLog = t.mock.method(console, 'error');
        const unhandled = [];
        const onUnhandled = (reason) => unhandled.push(reason);
        process.on('unhandledRejection', onUnhandled);
        t.after(() => process.off('unhandledRejection', onUnhandled));

        const requests = [];
        const staleId = 'stale-subscription-1';
        const router = await renderNotifications({
            notification: { ...notificationFor('Subscription', staleId), type: 'SharedUpdate' },
            requests,
            responses: {
                'patch /notifications/notification-1/read': { success: true },
                'get /subscriptions': { data: { subscriptions: mockSubscriptionsResponse.data.subscriptions } },
                [`get /subscriptions/${staleId}`]: () => {
                    throw apiError(scenario.status, scenario.code, scenario.message);
                },
            },
        });

        await act(async () => click(buttonByText('View subscription')));
        await act(async () => new Promise((resolve) => setImmediate(resolve)));

        assert.equal(router.state.location.pathname, '/subscriptions');
        assert.ok(requests.includes(`get /subscriptions/${staleId}`));
        assert.equal(document.querySelector('.dashboard-row-notification-highlight'), null);
        assert.equal(document.querySelector('.dashboard-invitation-highlight'), null);
        assert.equal(document.querySelector('[role="dialog"]'), null);
        assert.equal(scrolled.length, 0);
        assert.ok(document.querySelector('[data-subscription-id]'), 'The subscription list stays usable');
        assert.deepEqual(unhandled, []);
        assert.equal(errorLog.mock.callCount(), 0);
    });
}

it('handles a deleted product target without opening details or crashing', async (t) => {
    const errorLog = t.mock.method(console, 'error');
    const requests = [];
    const router = await renderNotifications({
        notification: notificationFor('Product', 'deleted-product-1'),
        requests,
        responses: {
            'patch /notifications/notification-1/read': { success: true },
            'get /products': {
                data: { products: mockProductsResponse.data.products.map((product) => ({ ...product, documents: [] })) },
            },
        },
    });

    await act(async () => click(buttonByText('View product')));
    await act(async () => new Promise((resolve) => setImmediate(resolve)));

    assert.equal(router.state.location.pathname, '/products');
    assert.equal(document.querySelector('.product-card--notification-highlight'), null);
    assert.equal(document.querySelector('[role="dialog"]'), null);
    assert.ok(requests.every((request) => !/^get \/products\/[^/]+$/.test(request)), JSON.stringify(requests));
    assert.equal(scrolled.length, 0);
    assert.ok(document.querySelector('[data-product-id]'), 'The product list stays usable');
    assert.equal(errorLog.mock.callCount(), 0);
});

it('keeps the notification unread and stays on the page when the notification itself is gone', async () => {
    const router = await renderNotifications({
        notification: notificationFor('Subscription', 42),
        requests: [],
        withLayout: true,
        responses: {
            'patch /notifications/notification-1/read': () => {
                throw apiError(404, 'RESOURCE_NOT_FOUND', 'Notification not found');
            },
        },
    });

    await act(async () => click(buttonByText('View subscription')));

    assert.equal(router.state.location.pathname, '/notifications');
    assert.ok(document.querySelector('.wd-notification-card--unread'));
    assert.ok(document.querySelector('.floating-notification-dot'));
    assert.match(document.querySelector('.toast--error').textContent, /Notification not found/);
});

it('reloads translated notifications and keeps read-state actions and the badge localized', async () => {
    const requests = [];
    const read = { ...notificationFor('Product', 12), isRead: true };
    const unread = { ...notificationFor('Subscription', 42), _id: 'notification-2' };
    await renderNotifications({
        requests,
        withLayout: true,
        responses: {
            'get /notifications': () => ({
                data: { notifications: [
                    { ...read, title: i18n.resolvedLanguage === 'he' ? 'תזכורת למוצר' : read.title },
                    unread,
                ] },
                meta: { totalCount: 2, unreadCount: 1 },
            }),
        },
    });
    const gets = requests.filter((request) => request === 'get /notifications').length;
    assert.ok(buttonByText('Mark all as read'));
    try {
        await act(async () => i18n.changeLanguage('he'));
        assert.ok(requests.filter((request) => request === 'get /notifications').length > gets);
        assert.ok(buttonByText('סימון כל ההתראות כנקראו'));
        assert.ok(document.querySelector('button[aria-label="סימון כלא נקראה"]'));
        assert.ok(document.querySelector('a[aria-label="התראות (1 שלא נקראו)"]'));
        assert.ok(document.querySelector('.floating-notification-dot'));
        assert.match(document.body.textContent, /תזכורת למוצר/);
        const titles = [...document.querySelectorAll('.wd-notification-group h2')]
            .map((heading) => heading.textContent);
        assert.deepEqual(titles, [i18n.t('notifications.subscriptions'), i18n.t('notifications.products')]);
        assert.ok(buttonByText(i18n.t('notifications.viewProduct')));
        assert.equal(document.querySelector('.page-header-subtitle').textContent,
            i18n.t('notifications.summaryUnread', { count: 2, total: 2, unread: 1 }));

    } finally {
        await act(async () => i18n.changeLanguage('en'));
    }
    assert.ok(buttonByText('Mark all as read'));
    assert.ok(document.querySelector('button[aria-label="Mark as unread"]'));
});

it('does not display cached notification text in the previous language during a language change', async () => {
    const pendingHebrew = deferred();
    const notification = { ...notificationFor('Product', 12), isRead: true };
    const response = (title) => ({
        data: { notifications: [{ ...notification, title }] },
        meta: { totalCount: 1, unreadCount: 0 }
    });
    await renderNotifications({
        requests: [],
        responses: {
            'get /notifications': () => i18n.resolvedLanguage === 'he'
                ? pendingHebrew.promise
                : response('English server reminder')
        }
    });
    assert.match(document.body.textContent, /English server reminder/);
    try {
        await act(async () => i18n.changeLanguage('he'));
        assert.doesNotMatch(document.body.textContent, /English server reminder/);
        assert.equal(document.querySelector('.wd-notification-card'), null);
        await act(async () => pendingHebrew.resolve(response('תזכורת בעברית')));
        assert.match(document.body.textContent, /תזכורת בעברית/);
        assert.ok(document.querySelector('.wd-notification-card--read'));
        assert.ok(document.querySelector('button[aria-label="סימון כלא נקראה"]'));
    } finally {
        await act(async () => i18n.changeLanguage('en'));
    }
});
