const { describe, it, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const env = require('../../../src/config/env');
const app = require('../../../src/app');
const User = require('../../../src/models/user.model');
const Notification = require('../../../src/models/notification.model');

const dbName = `watchdog_test_notif_api_${randomUUID().replaceAll('-', '')}`;
const PASSWORD_HASH = '$2b$10$' + 'a'.repeat(53);

let server;
let baseUrl;
let alice;
let bob;

function signToken(user, options = { expiresIn: '1h' }) {
    return jwt.sign({ userId: String(user._id) }, env.jwtSecret, options);
}

function signExpiredToken(user) {
    const issuedAt = Math.floor(Date.now() / 1000) - 3600;
    return jwt.sign(
        { userId: String(user._id), iat: issuedAt, exp: issuedAt + 60 },
        env.jwtSecret
    );
}

async function callApi(method, path, { user, authorization, body, language } = {}) {
    const headers = {};
    if (language) headers['Accept-Language'] = language;
    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }
    if (authorization !== undefined) {
        headers.Authorization = authorization;
    } else if (user) {
        headers.Authorization = `Bearer ${signToken(user)}`;
    }

    const response = await fetch(`${baseUrl}/api/v1/notifications${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
    });

    return { status: response.status, body: await response.json() };
}

async function insertNotification(user, overrides = {}) {
    return Notification.create({
        userId: user._id,
        type: 'SubscriptionBilling',
        title: 'Upcoming subscription billing',
        message: 'Your subscription will be billed tomorrow.',
        ...overrides,
    });
}

function assertErrorEnvelope(response, status, code) {
    assert.equal(response.status, status, JSON.stringify(response.body));
    assert.equal(response.body.success, false);
    assert.equal(response.body.error.code, code);
    assert.equal(typeof response.body.error.message, 'string');
    assert.ok(response.body.error.message.length > 0);
}

before(async () => {
    const uri = process.env.WATCHDOG_TEST_MONGO_URI;
    assert.ok(
        uri && /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/.test(uri),
        'A local WATCHDOG_TEST_MONGO_URI is required'
    );
    assert.equal(mongoose.connection.readyState, 0);

    await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 5000 });
    assert.equal(mongoose.connection.name, dbName);
    await Promise.all([User.init(), Notification.init()]);

    [alice, bob] = await User.create([
        { name: 'Alice', email: 'alice.api@example.test', passwordHash: PASSWORD_HASH },
        { name: 'Bob', email: 'bob.api@example.test', passwordHash: PASSWORD_HASH },
    ]);

    await new Promise((resolve, reject) => {
        server = app.listen(0, '127.0.0.1', () => {
            baseUrl = `http://127.0.0.1:${server.address().port}`;
            resolve();
        });
        server.once('error', reject);
    });
});

beforeEach(async () => {
    assert.equal(mongoose.connection.name, dbName);
    await Notification.deleteMany({});
});

after(async () => {
    try {
        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
        if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
            await mongoose.connection.dropDatabase();
        }
    } finally {
        await mongoose.disconnect();
    }
});

describe('Notifications REST API authentication', () => {
    const endpoints = [
        { method: 'GET', path: () => '' },
        { method: 'PATCH', path: () => '/read-all' },
        { method: 'PATCH', path: (id) => `/${id}/read`, body: { isRead: true } },
        { method: 'DELETE', path: (id) => `/${id}` },
        { method: 'DELETE', path: () => '' },
    ];

    for (const endpoint of endpoints) {
        const label = `${endpoint.method} /api/v1/notifications${endpoint.path(':id')}`;

        it(`${label} rejects missing, malformed and expired tokens without side effects`, async () => {
            const notification = await insertNotification(alice);
            const path = endpoint.path(notification._id);
            const options = { body: endpoint.body };

            const missing = await callApi(endpoint.method, path, options);
            assertErrorEnvelope(missing, 401, 'UNAUTHORIZED');

            const wrongScheme = await callApi(endpoint.method, path, {
                ...options,
                authorization: `Token ${signToken(alice)}`,
            });
            assertErrorEnvelope(wrongScheme, 401, 'UNAUTHORIZED');

            const malformed = await callApi(endpoint.method, path, {
                ...options,
                authorization: 'Bearer not-a-valid-jwt',
            });
            assertErrorEnvelope(malformed, 401, 'UNAUTHORIZED');

            const foreignSignature = await callApi(endpoint.method, path, {
                ...options,
                authorization: `Bearer ${jwt.sign({ userId: String(alice._id) }, `${env.jwtSecret}-other`)}`,
            });
            assertErrorEnvelope(foreignSignature, 401, 'UNAUTHORIZED');

            const expired = await callApi(endpoint.method, path, {
                ...options,
                authorization: `Bearer ${signExpiredToken(alice)}`,
            });
            assertErrorEnvelope(expired, 401, 'TOKEN_EXPIRED');

            const stored = await Notification.findById(notification._id).lean();
            assert.ok(stored, 'An unauthenticated request must not delete the notification');
            assert.equal(stored.isRead, false);
        });
    }
});

describe('GET /api/v1/notifications', () => {
    it('returns the envelope, newest-first ordering, user isolation and legacy read state', async () => {
        const oldest = await insertNotification(alice, {
            type: 'WarrantyExpiring',
            title: 'Warranty expires in 30 days',
            relatedEntityType: 'Product',
            relatedEntityId: new mongoose.Types.ObjectId(),
            createdAt: new Date('2026-01-01T08:00:00.000Z'),
            isRead: true,
            emailSent: true,
        });
        const legacy = await insertNotification(alice, {
            type: 'SharedUpdate',
            title: 'Shared subscription updated',
            createdAt: new Date('2026-01-02T08:00:00.000Z'),
        });
        await Notification.collection.updateOne({ _id: legacy._id }, { $unset: { isRead: '' } });
        const newest = await insertNotification(alice, {
            type: 'OfferEnding',
            title: 'Offer ends tomorrow',
            createdAt: new Date('2026-01-03T08:00:00.000Z'),
        });
        await insertNotification(bob, { createdAt: new Date('2026-01-04T08:00:00.000Z') });

        const response = await callApi('GET', '', { user: alice });

        assert.equal(response.status, 200);
        assert.equal(response.body.success, true);
        assert.deepEqual(response.body.meta, { totalCount: 3, unreadCount: 2 });

        const items = response.body.data.notifications;
        assert.deepEqual(
            items.map((item) => item._id),
            [String(newest._id), String(legacy._id), String(oldest._id)]
        );
        for (const item of items) {
            assert.equal(typeof item.isRead, 'boolean');
            assert.equal(typeof item.emailSent, 'boolean');
            assert.ok(!Number.isNaN(Date.parse(item.createdAt)));
        }
        assert.equal(items[1].isRead, false, 'A legacy document without isRead is unread');
        assert.equal(items[2].isRead, true);
        assert.equal(items[2].emailSent, true);
        assert.equal(items[0].emailSent, false);
    });

    it('returns an empty list with zero counters', async () => {
        await insertNotification(bob);

        const response = await callApi('GET', '', { user: alice });

        assert.deepEqual(response, {
            status: 200,
            body: {
                success: true,
                data: { notifications: [] },
                meta: { totalCount: 0, unreadCount: 0 },
            },
        });
    });
});

describe('PATCH /api/v1/notifications/:id/read', () => {
    it('marks a notification read with an empty body and returns the new unread count', async () => {
        const target = await insertNotification(alice);
        await insertNotification(alice);

        const response = await callApi('PATCH', `/${target._id}/read`, { user: alice });

        assert.equal(response.status, 200);
        assert.equal(response.body.message, 'Notification marked as read');
        assert.equal(response.body.data.notification.isRead, true);
        assert.equal(response.body.meta.unreadCount, 1);
        assert.equal((await Notification.findById(target._id).lean()).isRead, true);
    });

    it('rejects additional non-boolean isRead values and keeps the stored state', async () => {
        const target = await insertNotification(alice);

        for (const isRead of ['yes', 1, 'true']) {
            const response = await callApi('PATCH', `/${target._id}/read`, {
                user: alice,
                body: { isRead },
            });
            assertErrorEnvelope(response, 400, 'VALIDATION_ERROR');
            assert.deepEqual(response.body.error.details, [
                { field: 'isRead', message: 'isRead must be a boolean' },
            ]);
        }

        assert.equal((await Notification.findById(target._id).lean()).isRead, false);
    });

    it('rejects a malformed notification ID with VALIDATION_ERROR', async () => {
        const response = await callApi('PATCH', '/not-an-object-id/read', {
            user: alice,
            body: { isRead: true },
        });

        assertErrorEnvelope(response, 400, 'VALIDATION_ERROR');
        assert.deepEqual(response.body.error.details, [
            { field: 'id', message: 'Invalid notification ID' },
        ]);
    });

    it('returns RESOURCE_NOT_FOUND for a nonexistent notification', async () => {
        const response = await callApi('PATCH', `/${new mongoose.Types.ObjectId()}/read`, {
            user: alice,
        });

        assertErrorEnvelope(response, 404, 'RESOURCE_NOT_FOUND');
        assert.equal(response.body.error.message, 'Notification not found');
    });

    it('returns FORBIDDEN when another user changes the read state in either direction', async () => {
        const unread = await insertNotification(alice);
        const read = await insertNotification(alice, { isRead: true });

        const markRead = await callApi('PATCH', `/${unread._id}/read`, { user: bob });
        const markUnread = await callApi('PATCH', `/${read._id}/read`, {
            user: bob,
            body: { isRead: false },
        });

        for (const response of [markRead, markUnread]) {
            assertErrorEnvelope(response, 403, 'FORBIDDEN');
        }
        assert.equal((await Notification.findById(unread._id).lean()).isRead, false);
        assert.equal((await Notification.findById(read._id).lean()).isRead, true);
        assert.equal((await callApi('GET', '', { user: alice })).body.meta.unreadCount, 1);
    });

    it('is idempotent for repeated reads and repeated unreads', async () => {
        const target = await insertNotification(alice);
        const path = `/${target._id}/read`;

        for (const isRead of [true, true, false, false]) {
            const response = await callApi('PATCH', path, { user: alice, body: { isRead } });
            assert.equal(response.status, 200);
            assert.equal(response.body.data.notification.isRead, isRead);
            assert.equal(response.body.meta.unreadCount, isRead ? 0 : 1);
        }
    });
});

describe('PATCH /api/v1/notifications/read-all', () => {
    it('is not routed to the single read endpoint', async () => {
        await insertNotification(alice);

        const response = await callApi('PATCH', '/read-all', { user: alice, body: { isRead: false } });

        assert.equal(response.status, 200, JSON.stringify(response.body));
        assert.equal(response.body.message, 'All notifications marked as read');
        assert.deepEqual(response.body.data, { modifiedCount: 1 });
        assert.deepEqual(response.body.meta, { unreadCount: 0 });
    });

    it('returns modifiedCount 0 for a user without notifications', async () => {
        await insertNotification(bob);

        const response = await callApi('PATCH', '/read-all', { user: alice });

        assert.equal(response.status, 200);
        assert.deepEqual(response.body.data, { modifiedCount: 0 });
        assert.equal(await Notification.countDocuments({ userId: bob._id, isRead: false }), 1);
    });
});

describe('DELETE /api/v1/notifications/:id', () => {
    it('deletes an owned unread notification and updates the list counters', async () => {
        const target = await insertNotification(alice);
        await insertNotification(alice, { isRead: true });
        await insertNotification(alice);

        const response = await callApi('DELETE', `/${target._id}`, { user: alice });

        assert.deepEqual(response, {
            status: 200,
            body: { success: true, message: 'Notification deleted' },
        });
        assert.equal(await Notification.findById(target._id), null);
        const list = await callApi('GET', '', { user: alice });
        assert.deepEqual(list.body.meta, { totalCount: 2, unreadCount: 1 });
    });

    it('returns FORBIDDEN for another user and keeps the notification', async () => {
        const target = await insertNotification(alice);

        const response = await callApi('DELETE', `/${target._id}`, { user: bob });

        assertErrorEnvelope(response, 403, 'FORBIDDEN');
        assert.ok(await Notification.findById(target._id));
    });

    it('returns RESOURCE_NOT_FOUND for a nonexistent notification', async () => {
        const response = await callApi('DELETE', `/${new mongoose.Types.ObjectId()}`, { user: alice });

        assertErrorEnvelope(response, 404, 'RESOURCE_NOT_FOUND');
    });

    it('returns VALIDATION_ERROR for a malformed notification ID', async () => {
        await insertNotification(alice);

        const response = await callApi('DELETE', '/not-an-object-id', { user: alice });

        assertErrorEnvelope(response, 400, 'VALIDATION_ERROR');
        assert.equal(await Notification.countDocuments({}), 1);
    });
});

describe('DELETE /api/v1/notifications', () => {
    it('deletes only the caller notifications and reports the exact count', async () => {
        await insertNotification(alice);
        await insertNotification(alice, { isRead: true });
        const foreign = await insertNotification(bob);

        const response = await callApi('DELETE', '', { user: alice });

        assert.deepEqual(response, {
            status: 200,
            body: { success: true, message: 'All notifications deleted', data: { deletedCount: 2 } },
        });
        assert.equal(await Notification.countDocuments({ userId: alice._id }), 0);
        assert.ok(await Notification.findById(foreign._id));
        assert.deepEqual((await callApi('GET', '', { user: alice })).body.meta, {
            totalCount: 0,
            unreadCount: 0,
        });
    });

    it('succeeds with deletedCount 0 when the caller has no notifications', async () => {
        await insertNotification(bob);

        const response = await callApi('DELETE', '', { user: alice });

        assert.equal(response.status, 200);
        assert.deepEqual(response.body.data, { deletedCount: 0 });
        assert.equal(await Notification.countDocuments({}), 1);
    });
});

describe('Notification localization and read-state integration (Issue 6.2 + 6.7)', () => {
    it('localizes responses while preserving counters, read state and canonical messages', async () => {
        const message = 'Netflix will be billed tomorrow (24/12/2026): total ILS 90.00, your share ILS 45.00.';
        const target = await insertNotification(alice, { message });
        const options = { user: alice, language: 'he' };
        const readPath = `/${target._id}/read`;

        const localized = await callApi('GET', '', options);
        assert.equal(localized.status, 200);
        assert.deepEqual(localized.body.meta, { totalCount: 1, unreadCount: 1 });
        const notice = localized.body.data.notifications[0];
        assert.equal(notice.title, 'חיוב מנוי קרוב');
        assert.equal(notice.message, 'המנוי Netflix יחויב מחר (24/12/2026): סך הכול ILS 90.00, חלקך בתשלום ILS 45.00.');
        assert.equal(notice.isRead, false);

        const read = await callApi('PATCH', readPath, { ...options, body: { isRead: true } });
        assert.equal(read.status, 200);
        assert.equal(read.body.message, 'ההתראה סומנה כנקראה');
        assert.equal(read.body.data.notification.message, notice.message);
        assert.equal(read.body.data.notification.isRead, true);
        assert.equal(read.body.meta.unreadCount, 0);

        const unread = await callApi('PATCH', readPath, { ...options, body: { isRead: false } });
        assert.equal(unread.status, 200);
        assert.equal(unread.body.message, 'ההתראה סומנה כלא נקראה');
        assert.equal(unread.body.data.notification.isRead, false);
        assert.equal(unread.body.meta.unreadCount, 1);

        const invalid = await callApi('PATCH', readPath, { ...options, body: { isRead: 'yes' } });
        assertErrorEnvelope(invalid, 400, 'VALIDATION_ERROR');
        assert.deepEqual(invalid.body.error.details, [
            { field: 'isRead', message: 'סטטוס הקריאה חייב להיות ערך בוליאני' },
        ]);

        const bulk = await callApi('PATCH', '/read-all', options);
        assert.equal(bulk.status, 200);
        assert.equal(bulk.body.message, 'כל ההתראות סומנו כנקראו');
        assert.equal(bulk.body.meta.unreadCount, 0);

        const english = await callApi('GET', '', { user: alice, language: 'en' });
        assert.equal(english.status, 200);
        assert.equal(english.body.data.notifications[0].message, message);
        assert.equal(english.body.data.notifications[0].isRead, true);
        assert.equal(english.body.meta.unreadCount, 0);
        assert.equal((await Notification.findById(target._id).lean()).message, message);
    });
});
