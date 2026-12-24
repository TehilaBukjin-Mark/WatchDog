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
            clear: () => storage.clear(),
        },
    });
}

import mockClient, {
    resetMockStore,
    setMockProductState,
} from '../../src/mocks/mockClient.js';
import { TOKEN_STORAGE_KEY } from '../../src/constants/auth.constants.js';
import {
    MOCK_NOTIFICATION_TESTER_EMAIL,
    MOCK_NOTIFICATION_TESTER_PASSWORD,
    mockNotificationsResponse,
} from '../../src/mocks/mockData.js';
import {
    calculateWarrantyEndDateFromDuration,
    getWarrantyDisplayMeta,
    computeProductsSummary,
    filterAndSortProducts,
    validateSingleDocumentFile,
} from '../../src/utils/products.utils.js';
import {
    countUnreadNotifications,
    formatNotificationMessage,
    getNotificationCardStateClass,
    getNotificationNavigation,
    getNotificationsSummary,
    scrollNotificationTargetIntoView,
} from '../../src/utils/notifications.utils.js';

describe('Products, Warranties & Notifications UI Logic & Mock API (Issue 4.4)', () => {
    beforeEach(() => {
        localStorage.clear();
        resetMockStore();
        localStorage.setItem(TOKEN_STORAGE_KEY, 'mock-session-token');
    });

    it('validates and persists marking a notification unread in mock mode', async () => {
        const initial = await mockClient.get('/notifications');
        const notification = initial.data.notifications.find((item) => item.isRead);
        const path = `/notifications/${notification._id}/read`;
        await assert.rejects(() => mockClient.patch(path, { isRead: 'false' }), {
            status: 400,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Invalid input data',
                details: [{ field: 'isRead', message: 'isRead must be a boolean' }],
            },
        });

        const unreadCount = initial.meta.unreadCount + 1;
        for (let attempt = 0; attempt < 2; attempt += 1) {
            const response = await mockClient.patch(path, { isRead: false });
            assert.equal(response.message, 'Notification marked as unread');
            assert.equal(response.data.notification.isRead, false);
            assert.equal(response.meta.unreadCount, unreadCount);
        }

        const { default: reloadedClient } = await import('../../src/mocks/mockClient.js?reload-unread');
        const reloaded = await reloadedClient.get('/notifications');
        assert.equal(reloaded.data.notifications.find((item) => item._id === notification._id).isRead, false);
        assert.equal(reloaded.meta.unreadCount, unreadCount);
    });

    it('persists rapid read requests across a fresh mock client and keeps accounts isolated', async () => {
        const { data: { notifications } } = await mockClient.get('/notifications');
        const unread = notifications.filter((notification) => !notification.isRead);
        assert.ok(unread.length > 1);
        await Promise.all(unread.map((item) => mockClient.patch(`/notifications/${item._id}/read`)));

        const { default: reloadedClient } = await import('../../src/mocks/mockClient.js?reload-single');
        assert.equal((await reloadedClient.get('/notifications')).meta.unreadCount, 0);

        localStorage.removeItem(TOKEN_STORAGE_KEY);
        await assert.rejects(
            () => reloadedClient.patch('/notifications/read-all'),
            (error) => error.status === 401
        );
        const { data: { token } } = await reloadedClient.post('/auth/login', {
            email: MOCK_NOTIFICATION_TESTER_EMAIL,
            password: MOCK_NOTIFICATION_TESTER_PASSWORD,
        });
        localStorage.setItem(TOKEN_STORAGE_KEY, token);
        const testerList = await reloadedClient.get('/notifications');
        assert.ok(testerList.meta.unreadCount > 0);

        const readAll = await reloadedClient.patch('/notifications/read-all');
        assert.deepEqual(readAll, {
            success: true,
            message: 'All notifications marked as read',
            data: { modifiedCount: testerList.meta.unreadCount },
            meta: { unreadCount: 0 },
        });
        const { default: afterBulkReload } = await import('../../src/mocks/mockClient.js?reload-all');
        assert.equal((await afterBulkReload.get('/notifications')).meta.unreadCount, 0);
        assert.equal((await afterBulkReload.patch('/notifications/read-all')).data.modifiedCount, 0);

        await afterBulkReload.post('/auth/login', { email: 'demo@example.com', password: 'Password123!' });
        assert.equal((await afterBulkReload.get('/notifications')).meta.unreadCount, 0);
    });

    it('returns backend-shaped notifications and persists deletions across a reload', async () => {
        const notificationTypes = ['SubscriptionBilling', 'OfferEnding', 'WarrantyExpiring', 'SharedInvite', 'SharedUpdate'];
        const initial = await mockClient.get('/notifications');
        const items = initial.data.notifications;
        assert.equal(initial.success, true);
        assert.equal(initial.meta.totalCount, items.length);
        assert.equal(initial.meta.unreadCount, items.filter((item) => item.isRead === false).length);
        for (const item of items) {
            assert.equal(typeof item.isRead, 'boolean');
            assert.equal(typeof item.emailSent, 'boolean');
            assert.ok(notificationTypes.includes(item.type), item.type);
        }

        const unread = items.find((item) => !item.isRead);
        const deleted = await mockClient.delete(`/notifications/${unread._id}`);
        assert.deepEqual(deleted, { success: true, message: 'Notification deleted' });
        await assert.rejects(() => mockClient.delete(`/notifications/${unread._id}`), {
            status: 404,
            error: { code: 'RESOURCE_NOT_FOUND', message: 'Notification not found', details: [] },
        });

        const { default: afterDeleteReload } = await import('../../src/mocks/mockClient.js?reload-delete-one');
        const afterDelete = await afterDeleteReload.get('/notifications');
        assert.equal(afterDelete.meta.totalCount, initial.meta.totalCount - 1);
        assert.equal(afterDelete.meta.unreadCount, initial.meta.unreadCount - 1);
        assert.ok(afterDelete.data.notifications.every((item) => item._id !== unread._id));

        const cleared = await afterDeleteReload.delete('/notifications');
        assert.deepEqual(cleared, {
            success: true,
            message: 'All notifications deleted',
            data: { deletedCount: initial.meta.totalCount - 1 },
        });
        const { default: afterClearReload } = await import('../../src/mocks/mockClient.js?reload-delete-all');
        assert.deepEqual((await afterClearReload.get('/notifications')).meta, { totalCount: 0, unreadCount: 0 });
        assert.equal((await afterClearReload.delete('/notifications')).data.deletedCount, 0);
    });

    it(
        'rejects unauthenticated notification requests like the backend',
        async () => {
            localStorage.removeItem(TOKEN_STORAGE_KEY);
            const notificationId = mockNotificationsResponse.data.notifications[0]._id;
            const requests = [
                () => mockClient.get('/notifications'),
                () => mockClient.patch(`/notifications/${notificationId}/read`),
                () => mockClient.patch(`/notifications/${notificationId}/read`, { isRead: false }),
                () => mockClient.delete(`/notifications/${notificationId}`),
                () => mockClient.delete('/notifications'),
            ];
            for (const send of requests) {
                await assert.rejects(send, (error) =>
                    error.status === 401 && error.error.code === 'UNAUTHORIZED');
            }
        }
    );

    it('calculates warranty end date accurately with end-of-month clamping', () => {
        const oneYear = calculateWarrantyEndDateFromDuration('2026-01-31', 1, 'years');
        assert.equal(oneYear.toISOString(), '2027-01-31T00:00:00.000Z');

        // Leap/short month clamping: Jan 31 + 1 month -> Feb 28
        const oneMonthClamped = calculateWarrantyEndDateFromDuration('2026-01-31', 1, 'months');
        assert.equal(oneMonthClamped.toISOString(), '2026-02-28T00:00:00.000Z');

        assert.equal(calculateWarrantyEndDateFromDuration('2026-01-31', 0, 'months'), null);
        assert.equal(calculateWarrantyEndDateFromDuration('2026-01-31', 12, 'days'), null);
    });

    it('clamps warranty expiration correctly during leap years', () => {
        const end = calculateWarrantyEndDateFromDuration('2028-01-31', 1, 'months');
        assert.equal(end.toISOString(), '2028-02-29T00:00:00.000Z');

        const nextYear = calculateWarrantyEndDateFromDuration('2028-02-29', 1, 'years');
        assert.equal(nextYear.toISOString(), '2029-02-28T00:00:00.000Z');
    });

    it('rejects negative, fractional, and non-finite warranty durations', () => {
        for (const duration of [-1, 1.5, NaN, Infinity, -Infinity]) {
            assert.equal(
                calculateWarrantyEndDateFromDuration('2026-01-31', duration, 'months'),
                null
            );
        }
    });

    it('rejects missing and invalid purchase dates', () => {
        for (const purchaseDate of ['', null, undefined, 'invalid-date']) {
            assert.equal(
                calculateWarrantyEndDateFromDuration(purchaseDate, 12, 'months'),
                null
            );
        }
    });

    it('rejects warranty durations outside the supported date range', () => {
        assert.equal(
            calculateWarrantyEndDateFromDuration('2026-01-31', Number.MAX_SAFE_INTEGER, 'months'),
            null
        );

        assert.equal(
            calculateWarrantyEndDateFromDuration('2026-01-31', Number.MAX_SAFE_INTEGER, 'years'),
            null
        );

        assert.equal(
            calculateWarrantyEndDateFromDuration('2026-01-31', 4000000, 'months'),
            null
        );

        assert.equal(
            calculateWarrantyEndDateFromDuration('2026-01-30', 3284959, 'months'),
            null
        );
    });

    it('accepts supported image formats for product images', () => {
        for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
            const file = { name: 'product-image', size: 1024, type };
            assert.equal(validateSingleDocumentFile(file, 'ProductImage'), null);
        }
    });

    it('enforces the exact document file size boundary', () => {
        const maxSize = 5 * 1024 * 1024;
        const file = {
            name: 'receipt.pdf',
            size: maxSize,
            type: 'application/pdf',
        };

        assert.equal(validateSingleDocumentFile(file, 'Receipt'), null);

        assert.ok(
            validateSingleDocumentFile(
                { ...file, size: maxSize + 1 },
                'Receipt'
            )
        );
    });

    it('classifies warranty status badges (active, expiringSoon <= 30d, expired) and computes KPI summary', async () => {
        const res = await mockClient.get('/products');
        const products = res.data.products;

        const summary = computeProductsSummary(products);
        assert.equal(summary.total, 3);
        assert.equal(summary.active, 2);
        assert.equal(summary.expiringSoon, 1);
        assert.equal(summary.expired, 1);

        const macbook = products.find((p) => p.name.includes('MacBook'));
        assert.equal(getWarrantyDisplayMeta(macbook).key, 'expiringSoon');
        assert.equal(getWarrantyDisplayMeta(macbook).variant, 'warning');

        const sony = products.find((p) => p.name.includes('Sony'));
        assert.equal(getWarrantyDisplayMeta(sony).key, 'expired');
        assert.equal(getWarrantyDisplayMeta(sony).variant, 'danger');
    });

    it('filters and sorts products locally by search, status, and dates', async () => {
        const res = await mockClient.get('/products');
        const products = res.data.products;

        const byStore = filterAndSortProducts(products, { search: 'ksp' });
        assert.equal(byStore.length, 1);
        assert.equal(byStore[0].storeName, 'KSP');

        const expiredOnly = filterAndSortProducts(products, { status: 'EXPIRED' });
        assert.equal(expiredOnly.length, 1);
        assert.equal(expiredOnly[0].isWarrantyExpired, true);

        const sortedByWarrantyAsc = filterAndSortProducts(products, {
            sortBy: 'warrantyEndDate',
            sortOrder: 'asc',
        });
        assert.equal(sortedByWarrantyAsc[0].name, 'MacBook Pro 14"');
        assert.equal(sortedByWarrantyAsc[1].name, 'מכונת קפה DeLonghi Magnifica');
        assert.equal(sortedByWarrantyAsc[2].name, 'אוזניות Sony WH-1000XM5');
    });

    it('validates document file size, mime type, and ProductImage image-only constraint', () => {
        const validPdf = { name: 'receipt.pdf', size: 1024, type: 'application/pdf' };
        assert.equal(validateSingleDocumentFile(validPdf, 'Receipt'), null);
        assert.ok(validateSingleDocumentFile(validPdf, 'ProductImage'));

        const oversized = { name: 'huge.png', size: 6 * 1024 * 1024, type: 'image/png' };
        assert.ok(validateSingleDocumentFile(oversized, 'ProductImage'));

        const unsupported = { name: 'doc.exe', size: 500, type: 'application/x-msdownload' };
        assert.ok(validateSingleDocumentFile(unsupported, 'Receipt'));
    });

    it('supports full Product CRUD, multipart document upload/download/delete, and state simulations in mockClient', async () => {
        const initial = await mockClient.get('/products');
        assert.equal(initial.data.products.length, 3);
        // List endpoint returns documentsCount and thumbnailUrl, not full documents array
        assert.equal(Object.hasOwn(initial.data.products[0], 'documents'), false);

        // Create with FormData + File attachment
        const formData = new FormData();
        formData.append('name', 'שואב אבק Dyson V15');
        formData.append('purchaseDate', '2026-12-01');
        formData.append('warrantyDurationValue', '2');
        formData.append('warrantyDurationUnit', 'years');
        formData.append('storeName', 'א.ל.מ');
        formData.append('notes', 'אחריות שנתיים יבואן');
        const sampleFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'dyson.png', {
            type: 'image/png',
        });
        formData.append('files', sampleFile);
        formData.append('documentTypes', JSON.stringify(['ProductImage']));

        const created = await mockClient.post('/products', formData);
        assert.equal(created.success, true);
        assert.equal(created.data.product.name, 'שואב אבק Dyson V15');
        assert.equal(created.data.product.warrantyEndDate, '2028-12-01T00:00:00.000Z');
        assert.equal(created.data.product.documents.length, 1);

        const productId = created.data.product._id;
        const docId = created.data.product.documents[0]._id;

        // Fetch binary blob for preview/download
        const blob = await mockClient.get(`/products/${productId}/documents/${docId}/file`, {
            responseType: 'blob',
        });
        assert.equal(blob instanceof Blob, true);

        // Update product metadata
        const updated = await mockClient.put(`/products/${productId}`, {
            storeName: 'מחסני חשמל',
            notes: 'עודכן',
        });
        assert.equal(updated.data.product.storeName, 'מחסני חשמל');

        // Delete document
        const afterDocDelete = await mockClient.delete(`/products/${productId}/documents/${docId}`);
        assert.equal(afterDocDelete.data.product.documents.length, 0);

        // Delete product
        const deleted = await mockClient.delete(`/products/${productId}`);
        assert.equal(deleted.success, true);

        // Empty & error state simulations
        setMockProductState('empty');
        const emptyRes = await mockClient.get('/products');
        assert.equal(emptyRes.data.products.length, 0);

        setMockProductState('error');
        await assert.rejects(
            () => mockClient.get('/products'),
            (err) => err.status === 500 && err.error.code === 'INTERNAL_SERVER_ERROR'
        );
    });

    it('supports listing, marking as read, deleting, and clearing notifications in mockClient', async () => {
        const listRes = await mockClient.get('/notifications');
        assert.equal(listRes.data.notifications.length, 4);
        assert.equal(listRes.meta.totalCount, 4);
        assert.equal(listRes.meta.unreadCount, 2);
        assert.ok(
            listRes.data.notifications.some(
                (notification) =>
                    notification.type === 'SharedInvite' &&
                    notification.relatedEntityType === 'Subscription' &&
                    Boolean(notification.relatedEntityId)
            )
        );

        const unreadNotification = listRes.data.notifications.find(
            (notification) => notification.isRead === false
        );
        const markedRead = await mockClient.patch(
            `/notifications/${unreadNotification._id}/read`
        );
        assert.equal(markedRead.message, 'Notification marked as read');
        assert.equal(markedRead.data.notification.isRead, true);

        const markedReadAgain = await mockClient.patch(
            `/notifications/${unreadNotification._id}/read`
        );
        assert.equal(markedReadAgain.data.notification.isRead, true);

        const afterRead = await mockClient.get('/notifications');
        assert.equal(afterRead.meta.unreadCount, 1);

        await assert.rejects(
            () => mockClient.patch('/notifications/missing-notification/read'),
            (err) =>
                err.status === 404 &&
                err.error.code === 'RESOURCE_NOT_FOUND'
        );

        const delOne = await mockClient.delete(
            `/notifications/${unreadNotification._id}`
        );
        assert.equal(delOne.success, true);
        assert.equal(delOne.message, 'Notification deleted');

        const afterOne = await mockClient.get('/notifications');
        assert.equal(afterOne.data.notifications.length, 3);

        const delAll = await mockClient.delete('/notifications');
        assert.equal(delAll.success, true);
        assert.equal(delAll.message, 'All notifications deleted');
        assert.equal(delAll.data.deletedCount, 3);

        const afterAll = await mockClient.get('/notifications');
        assert.equal(afterAll.data.notifications.length, 0);
        assert.equal(afterAll.meta.unreadCount, 0);
    });

    it('shows currency symbols in messages and counts unread notifications in the summary', () => {
        assert.equal(formatNotificationMessage('Your share is ILS 23.30.'), 'Your share is \u20AA23.30.');
        assert.equal(formatNotificationMessage('Regular rate (USD 9.9)'), 'Regular rate ($9.9)');
        assert.equal(formatNotificationMessage('Prices in ILS only'), 'Prices in ILS only');
        assert.equal(getNotificationsSummary([]), '0 notifications');
        assert.equal(getNotificationsSummary([{ isRead: true }]), '1 notification');
        assert.equal(getNotificationsSummary([{ isRead: true }, { isRead: false }]), '2 notifications, 1 unread');
    });

    it('derives read styling, unread badge counts, and modal-free target navigation', () => {
        const notifications = [
            {
                _id: 'notification-unread',
                isRead: false,
                relatedEntityType: 'Product',
                relatedEntityId: 'product-1',
            },
            {
                _id: 'notification-read',
                isRead: true,
                relatedEntityType: 'Subscription',
                relatedEntityId: 'subscription-1',
            },
        ];

        assert.equal(countUnreadNotifications(notifications), 1);
        assert.equal(
            getNotificationCardStateClass(notifications[0]),
            'wd-notification-card--unread'
        );
        assert.equal(
            getNotificationCardStateClass(notifications[1]),
            'wd-notification-card--read'
        );
        assert.deepEqual(getNotificationNavigation(notifications[0]), {
            pathname: '/products',
            state: {
                notificationTarget: {
                    entityType: 'Product',
                    entityId: 'product-1',
                },
            },
        });
        assert.deepEqual(getNotificationNavigation(notifications[1]), {
            pathname: '/subscriptions',
            state: {
                notificationTarget: {
                    entityType: 'Subscription',
                    entityId: 'subscription-1',
                },
            },
        });
    });

    it('scrolls the visible notification target into view', () => {
        const hiddenElement = {
            getAttribute: () => 'subscription-1',
            getClientRects: () => [],
            scrollIntoView() {
                assert.fail('The hidden responsive target must not be scrolled');
            },
        };
        let scrollOptions = null;
        const visibleElement = {
            getAttribute: () => 'subscription-1',
            getClientRects: () => [{}],
            scrollIntoView(options) {
                scrollOptions = options;
            },
        };
        const root = {
            querySelectorAll(selector) {
                assert.equal(selector, '[data-subscription-id]');
                return [hiddenElement, visibleElement];
            },
        };

        assert.equal(
            scrollNotificationTargetIntoView(
                'data-subscription-id',
                'subscription-1',
                root
            ),
            true
        );
        assert.deepEqual(scrollOptions, {
            behavior: 'auto',
            block: 'center',
        });
    });

    it('rejects empty (0 bytes) files and missing file input in validateSingleDocumentFile', () => {
        const emptyFile = { name: 'empty.pdf', size: 0, type: 'application/pdf' };
        assert.ok(validateSingleDocumentFile(emptyFile, 'Receipt'));
        assert.ok(validateSingleDocumentFile(null, 'Receipt'));
    });

    it('enforces cumulative 5-document limit when adding files to an existing product in mockClient', async () => {
        const createForm = new FormData();
        createForm.append('name', 'טלוויזיה LG OLED');
        createForm.append('purchaseDate', '2026-12-01');
        createForm.append('warrantyDurationValue', '1');
        createForm.append('warrantyDurationUnit', 'years');

        const initialTypes = [];
        for (let i = 1; i <= 4; i += 1) {
            const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], `doc-${i}.pdf`, {
                type: 'application/pdf',
            });
            createForm.append('files', file);
            initialTypes.push('Receipt');
        }
        createForm.append('documentTypes', JSON.stringify(initialTypes));

        const created = await mockClient.post('/products', createForm);
        const productId = created.data.product._id;
        assert.equal(created.data.product.documents.length, 4);

        // Attempt to add 2 more files (4 + 2 = 6 > 5)
        const extraForm = new FormData();
        for (let i = 5; i <= 6; i += 1) {
            const file = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], `doc-${i}.pdf`, {
                type: 'application/pdf',
            });
            extraForm.append('files', file);
        }
        extraForm.append('documentTypes', JSON.stringify(['Receipt', 'Receipt']));

        await assert.rejects(
            () => mockClient.post(`/products/${productId}/documents`, extraForm),
            (err) => err.success === false && err.status === 400
        );

        // Verify product still has only the original 4 documents
        const fetched = await mockClient.get(`/products/${productId}`);
        assert.equal(fetched.data.product.documents.length, 4);
    });
});

describe('Warranty display grammar regression', () => {
    const cases = [
        [-2, 'Expired 2 days ago'],
        [-1, 'Expired 1 day ago'],
        [0, 'Expires Today'],
        [1, '1 day remaining'],
        [2, '2 days remaining'],
    ];

    for (const [days, expected] of cases) {
        it('displays correct grammar for ' + days + ' days', () => {
            const product = {
                daysUntilExpiration: days,
                isWarrantyExpired: days < 0,
            };

            const result = getWarrantyDisplayMeta(product);

            assert.equal(result.subLabel, expected);
        });
    }
});


describe('Warranty summary and filter regression', () => {
    const products = [365, 31, 30, 15, 1, 0, -1, -30].map(days => ({
        name: 'Product ' + days,
        daysUntilExpiration: days,
        isWarrantyExpired: days < 0,
    }));

    it('includes expiring warranties in the active filter', () => {
        const result = filterAndSortProducts(products, {
            status: 'ACTIVE',
        });

        assert.deepEqual(
            result.map(p => p.daysUntilExpiration),
            [365, 31, 30, 15, 1, 0]
        );
    });

    it('includes only warranties expiring within 0 to 30 days', () => {
        const result = filterAndSortProducts(products, {
            status: 'EXPIRING_SOON',
        });

        assert.deepEqual(
            result.map(p => p.daysUntilExpiration),
            [30, 15, 1, 0]
        );
    });

    it('excludes warranties expiring today from expired results', () => {
        const result = filterAndSortProducts(products, {
            status: 'EXPIRED',
        });

        assert.deepEqual(
            result.map(p => p.daysUntilExpiration),
            [-1, -30]
        );
    });

    it('keeps summary counters consistent with status filters', () => {
        const summary = computeProductsSummary(products);

        assert.deepEqual(summary, {
            total: 8,
            active: 6,
            expiringSoon: 4,
            expired: 2,
        });

        const statuses = {
            total: 'ALL',
            active: 'ACTIVE',
            expiringSoon: 'EXPIRING_SOON',
            expired: 'EXPIRED',
        };

        for (const [key, status] of Object.entries(statuses)) {
            assert.equal(
                summary[key],
                filterAndSortProducts(products, { status }).length
            );
        }
    });
});

describe('Expired products always sort last', () => {
    // purchaseDate order deliberately differs from warrantyEndDate order.
    const products = [
        { name: 'A expired', daysUntilExpiration: -200, warrantyEndDate: '2026-01-01', purchaseDate: '2025-06-01' },
        { name: 'D no dates', daysUntilExpiration: null, warrantyEndDate: null, purchaseDate: null },
        { name: 'Z expired', daysUntilExpiration: -1, warrantyEndDate: '2026-07-01', purchaseDate: '2024-01-01' },
        { name: 'C active', daysUntilExpiration: 300, warrantyEndDate: '2027-05-01', purchaseDate: '2024-02-01' },
        { name: 'M expired no dates', isWarrantyExpired: true, warrantyEndDate: null, purchaseDate: null },
        { name: 'B expiring', daysUntilExpiration: 5, warrantyEndDate: '2026-07-07', purchaseDate: '2025-07-07' },
    ];

    const cases = [
        ['warrantyEndDate', 'asc', ['B expiring', 'C active', 'D no dates', 'A expired', 'Z expired', 'M expired no dates']],
        ['warrantyEndDate', 'desc', ['C active', 'B expiring', 'D no dates', 'Z expired', 'A expired', 'M expired no dates']],
        ['purchaseDate', 'asc', ['C active', 'B expiring', 'D no dates', 'Z expired', 'A expired', 'M expired no dates']],
        ['purchaseDate', 'desc', ['B expiring', 'C active', 'D no dates', 'A expired', 'Z expired', 'M expired no dates']],
        ['name', 'asc', ['B expiring', 'C active', 'D no dates', 'A expired', 'M expired no dates', 'Z expired']],
        ['name', 'desc', ['D no dates', 'C active', 'B expiring', 'Z expired', 'M expired no dates', 'A expired']],
    ];

    for (const [sortBy, sortOrder, expected] of cases) {
        it(`sorts by ${sortBy} ${sortOrder}`, () => {
            assert.deepEqual(
                filterAndSortProducts(products, { sortBy, sortOrder }).map((p) => p.name),
                expected
            );
        });
    }
});
