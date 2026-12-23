
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const express = require('express');
const jwt = require('jsonwebtoken');

const User = require('../../../src/models/user.model');
const Notification = require('../../../src/models/notification.model');
const repo = require('../../../src/repositories/notification.repository');
const env = require('../../../src/config/env');
const notificationRoutes = require('../../../src/modules/notifications/notification.routes');
const { errorMiddleware } = require('../../../src/middlewares/error.middleware');

const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;
const TTL_SECONDS = 7 * 24 * 60 * 60;

let owner;
let otherUser;
let server;

const id = () => new mongoose.Types.ObjectId();

const notificationData = (overrides = {}) => ({
    userId: owner._id,
    type: 'SubscriptionBilling',
    title: 'Upcoming payment',
    message: 'Your subscription payment is approaching',
    ...overrides,
});

const create = overrides =>
    repo.createNotification(notificationData(overrides));

const read = notification =>
    Notification.findById(notification._id);

before(async () => {
    const uri = process.env.WATCHDOG_TEST_MONGO_URI;

    assert.ok(
        uri && /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/.test(uri),
        'A local WATCHDOG_TEST_MONGO_URI is required'
    );

    assert.equal(mongoose.connection.readyState, 0);

    await mongoose.connect(uri, {
        dbName,
        serverSelectionTimeoutMS: 5000,
    });

    assert.equal(mongoose.connection.name, dbName);

    await User.init();
    await Notification.init();

    const passwordHash = '$2b$10$' + 'a'.repeat(53);

    owner = await User.create({
        name: 'Owner',
        email: 'owner@example.test',
        passwordHash,
    });

    otherUser = await User.create({
        name: 'Other User',
        email: 'other@example.test',
        passwordHash,
    });

    const app = express();
    app.use(express.json());
    app.use('/api/v1/notifications', notificationRoutes);
    app.use(errorMiddleware);
    await new Promise((resolve, reject) => {
        server = app.listen(0, '127.0.0.1', resolve);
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
            await new Promise((resolve, reject) => {
                server.close((error) => error ? reject(error) : resolve());
            });
        }
        if (
            mongoose.connection.readyState === 1 &&
            mongoose.connection.name === dbName
        ) {
            await mongoose.connection.dropDatabase();
        }
    } finally {
        await mongoose.disconnect();
    }
});

async function requestNotifications(method, path, user, payload) {
    const headers = {};
    if (payload !== undefined) headers['Content-Type'] = 'application/json';
    if (user) {
        const token = jwt.sign({ userId: String(user._id) }, env.jwtSecret, { expiresIn: '1h' });
        headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/v1/notifications${path}`,
        { method, headers, body: JSON.stringify(payload) }
    );
    return { status: response.status, body: await response.json() };
}

test('PATCH persists single reads in MongoDB and GET returns the updated unread count', async () => {
    const target = await create();
    await create();
    const beforeRead = await requestNotifications('GET', '', owner);
    assert.equal(beforeRead.body.meta.unreadCount, 2);

    const patched = await requestNotifications('PATCH', `/${target._id}/read`, owner);
    assert.equal(patched.status, 200);
    assert.equal(patched.body.data.notification.isRead, true);
    assert.equal(patched.body.meta.unreadCount, 1);
    assert.equal((await Notification.collection.findOne({ _id: target._id })).isRead, true);

    const list = await requestNotifications('GET', '', owner);
    assert.equal(list.status, 200);
    assert.equal(list.body.meta.unreadCount, 1);
    assert.equal(list.body.data.notifications.find((item) => item._id === String(target._id)).isRead, true);
});

test('PATCH persists false, scopes unread counts to the owner, and is idempotent', async () => {
    const target = await create({ isRead: true });
    await create({ userId: otherUser._id });
    const path = `/${target._id}/read`;
    const payload = { isRead: false };

    assert.equal((await requestNotifications('GET', '', owner)).body.meta.unreadCount, 0);
    const foreignUpdate = await requestNotifications('PATCH', path, otherUser, payload);
    assert.equal(foreignUpdate.status, 403);
    assert.equal(foreignUpdate.body.error.code, 'FORBIDDEN');
    assert.equal((await Notification.collection.findOne({ _id: target._id })).isRead, true);

    for (let attempt = 0; attempt < 2; attempt += 1) {
        const patched = await requestNotifications('PATCH', path, owner, payload);
        assert.equal(patched.status, 200);
        assert.equal(patched.body.message, 'Notification marked as unread');
        assert.equal(patched.body.data.notification.isRead, false);
        assert.equal(patched.body.meta.unreadCount, 1);
    }

    assert.equal((await Notification.collection.findOne({ _id: target._id })).isRead, false);
    const list = await requestNotifications('GET', '', owner);
    assert.equal(list.body.meta.unreadCount, 1);
    assert.equal(list.body.data.notifications[0].isRead, false);

    const defaultRead = await requestNotifications('PATCH', path, owner, {});
    assert.equal(defaultRead.body.data.notification.isRead, true);
    assert.equal(defaultRead.body.meta.unreadCount, 0);
});

test('PATCH rejects non-boolean read states without changing the notification', async () => {
    const target = await create({ isRead: true });
    for (const isRead of ['false', null, 0, {}, []]) {
        const response = await requestNotifications('PATCH', `/${target._id}/read`, owner, { isRead });
        assert.equal(response.status, 400);
        assert.equal(response.body.error.code, 'VALIDATION_ERROR');
        assert.deepEqual(response.body.error.details, [
            { field: 'isRead', message: 'isRead must be a boolean' },
        ]);
    }
    assert.equal((await Notification.collection.findOne({ _id: target._id })).isRead, true);
});

test('PATCH read-all marks owned unread and legacy notifications, is idempotent and requires authentication', async () => {
    const unread = await create();
    const legacy = await create();
    await Notification.collection.updateOne({ _id: legacy._id }, { $unset: { isRead: '' } });
    await create({ isRead: true });
    const foreign = await create({ userId: otherUser._id });

    assert.equal((await requestNotifications('PATCH', '/read-all')).status, 401);
    assert.equal((await requestNotifications('GET', '', owner)).body.meta.unreadCount, 2);

    const expected = {
        success: true,
        message: 'All notifications marked as read',
        data: { modifiedCount: 2 },
        meta: { unreadCount: 0 }
    };
    assert.deepEqual(await requestNotifications('PATCH', '/read-all', owner), {
        status: 200,
        body: expected
    });
    assert.deepEqual(await requestNotifications('PATCH', '/read-all', owner), {
        status: 200,
        body: { ...expected, data: { modifiedCount: 0 } }
    });

    for (const notification of [unread, legacy]) {
        assert.equal((await Notification.collection.findOne({ _id: notification._id })).isRead, true);
    }
    assert.equal((await read(foreign)).isRead, false);
    const list = await requestNotifications('GET', '', owner);
    assert.equal(list.body.meta.unreadCount, 0);
    assert.ok(list.body.data.notifications.every((notification) => notification.isRead === true));
    assert.equal((await requestNotifications('GET', '', otherUser)).body.meta.unreadCount, 1);
});

test('createNotification persists notification data and defaults', async () => {
    const notification = await create();

    const saved = await read(notification);

    assert.ok(saved);
    assert.equal(String(saved.userId), String(owner._id));
    assert.equal(saved.type, 'SubscriptionBilling');
    assert.equal(saved.title, 'Upcoming payment');
    assert.equal(saved.message, notification.message);
    assert.equal(saved.emailSent, false);
    assert.equal(saved.isRead, false);
    assert.ok(saved.createdAt instanceof Date);
});

test('createNotification persists optional related entity fields', async () => {
    const relatedEntityId = id();

    const notification = await create({
        relatedEntityId,
        relatedEntityType: 'Subscription',
        dedupKey: 'subscription-billing-1',
    });

    const saved = await read(notification);

    assert.equal(
        String(saved.relatedEntityId),
        String(relatedEntityId)
    );

    assert.equal(saved.relatedEntityType, 'Subscription');
    assert.equal(saved.dedupKey, 'subscription-billing-1');
});

test('createNotification rejects missing required fields', async () => {
    for (const field of [
        'userId',
        'type',
        'title',
        'message',
    ]) {
        await assert.rejects(
            () => create({ [field]: undefined }),
            { name: 'ValidationError' }
        );
    }

    assert.equal(await Notification.countDocuments(), 0);
});

test('createNotification rejects invalid notification types', async () => {
    await assert.rejects(
        () => create({ type: 'InvalidType' }),
        { name: 'ValidationError' }
    );

    assert.equal(await Notification.countDocuments(), 0);
});

test('createNotification validates related entity fields', async () => {
    const invalidData = [
        { relatedEntityId: id() },
        { relatedEntityType: 'Subscription' },
        {
            relatedEntityId: id(),
            relatedEntityType: 'InvalidType',
        },
    ];

    for (const data of invalidData) {
        await assert.rejects(
            () => create(data),
            { name: 'ValidationError' }
        );
    }

    assert.equal(await Notification.countDocuments(), 0);
});

test('createNotification rejects an empty dedupKey', async () => {
    await assert.rejects(
        () => create({ dedupKey: '' }),
        { name: 'ValidationError' }
    );

    assert.equal(await Notification.countDocuments(), 0);
});

test('createNotification returns null for duplicate dedupKey', async () => {
    const dedupKey = 'duplicate-notification';

    const first = await create({ dedupKey });

    const second = await create({
        dedupKey,
        title: 'Duplicate title',
    });

    assert.ok(first);
    assert.equal(second, null);

    assert.equal(
        await Notification.countDocuments({ dedupKey }),
        1
    );

    assert.equal((await read(first)).title, 'Upcoming payment');
});

test('createNotification allows different dedupKeys', async () => {
    const first = await create({
        dedupKey: 'notification-1',
    });

    const second = await create({
        dedupKey: 'notification-2',
    });

    assert.ok(first);
    assert.ok(second);
    assert.notEqual(String(first._id), String(second._id));
    assert.equal(await Notification.countDocuments(), 2);
});

test('createNotification allows multiple notifications without dedupKey', async () => {
    const first = await create();
    const second = await create();
    const third = await create();

    assert.ok(first);
    assert.ok(second);
    assert.ok(third);

    assert.equal(await Notification.countDocuments(), 3);

    assert.equal(
        await Notification.countDocuments({
            dedupKey: { $exists: false },
        }),
        3
    );
});

test('concurrent creation with the same dedupKey succeeds only once', async () => {
    const dedupKey = 'concurrent-notification';

    const results = await Promise.all(
        Array.from({ length: 10 }, () => create({ dedupKey }))
    );

    const successful = results.filter(result => result !== null);
    const duplicates = results.filter(result => result === null);

    assert.equal(successful.length, 1);
    assert.equal(duplicates.length, 9);

    assert.equal(
        await Notification.countDocuments({ dedupKey }),
        1
    );
});

test('concurrent creation without dedupKey allows all notifications', async () => {
    const results = await Promise.all(
        Array.from({ length: 10 }, () => create())
    );

    assert.ok(results.every(result => result !== null));
    assert.equal(await Notification.countDocuments(), 10);
});

test('createNotification propagates duplicate ID errors', async () => {
    const notificationId = id();

    await create({
        _id: notificationId,
        dedupKey: 'first-key',
    });

    await assert.rejects(
        () => create({
            _id: notificationId,
            dedupKey: 'second-key',
        }),
        error => {
            assert.equal(error.code, 11000);
            assert.equal(error.keyPattern?._id, 1);
            return true;
        }
    );

    assert.equal(await Notification.countDocuments(), 1);
});

test('findUserNotifications isolates users and sorts newest first', async () => {
    const now = Date.now();

    const oldest = await create({
        createdAt: new Date(now - 3000),
    });

    const newest = await create({
        createdAt: new Date(now - 1000),
    });

    const middle = await create({
        createdAt: new Date(now - 2000),
    });

    await create({
        userId: otherUser._id,
        createdAt: new Date(now),
    });

    const results = await repo.findUserNotifications(owner._id);

    assert.deepEqual(
        results.map(notification => String(notification._id)),
        [newest, middle, oldest].map(
            notification => String(notification._id)
        )
    );
});

test('findUserNotifications returns an empty array for an unknown user', async () => {
    await create();

    assert.deepEqual(
        await repo.findUserNotifications(id()),
        []
    );
});

test('findNotificationById returns a notification or null', async () => {
    const notification = await create();

    const found = await repo.findNotificationById(notification._id);

    assert.equal(String(found._id), String(notification._id));
    assert.equal(found.title, notification.title);

    assert.equal(
        await repo.findNotificationById(id()),
        null
    );
});

test('markNotificationRead is owned and idempotent', async () => {
    const notification = await create();

    const first = await repo.markNotificationRead(
        notification._id,
        owner._id
    );
    const second = await repo.markNotificationRead(
        notification._id,
        owner._id
    );

    assert.equal(first.isRead, true);
    assert.equal(second.isRead, true);
    assert.equal((await read(notification)).isRead, true);
});

test('markNotificationRead does not update another user notification', async () => {
    const notification = await create();

    assert.equal(
        await repo.markNotificationRead(
            notification._id,
            otherUser._id
        ),
        null
    );
    assert.equal((await read(notification)).isRead, false);
});

test('markNotificationRead persists an explicit unread state', async () => {
    const notification = await create({ isRead: true });

    const updated = await repo.markNotificationRead(notification._id, owner._id, false);

    assert.equal(updated.isRead, false);
    assert.equal((await Notification.collection.findOne({ _id: notification._id })).isRead, false);
});

test('countUnreadNotifications and markAllNotificationsRead treat legacy documents as unread', async () => {
    await create();
    await create({ isRead: true });
    const legacy = await create();
    await Notification.collection.updateOne({ _id: legacy._id }, { $unset: { isRead: '' } });
    const foreign = await create({ userId: otherUser._id });

    assert.equal(await repo.countUnreadNotifications(owner._id), 2);
    assert.equal(await repo.markAllNotificationsRead(owner._id), 2);
    assert.equal(await repo.countUnreadNotifications(owner._id), 0);
    assert.equal(await repo.markAllNotificationsRead(owner._id), 0);
    assert.equal((await Notification.collection.findOne({ _id: legacy._id })).isRead, true);
    assert.equal((await read(foreign)).isRead, false);
    assert.equal(await repo.countUnreadNotifications(otherUser._id), 1);
});

test('createNotification accepts every supported type with or without a related entity', async () => {
    const types = ['SubscriptionBilling', 'OfferEnding', 'WarrantyExpiring', 'SharedInvite', 'SharedUpdate'];

    for (const type of types) {
        const withoutEntity = await create({ type, relatedEntityId: null, relatedEntityType: null });
        assert.equal(withoutEntity.type, type);
        assert.equal(withoutEntity.relatedEntityType, null);
    }
    await create({ type: 'WarrantyExpiring', relatedEntityId: id(), relatedEntityType: 'Product' });
    await create({ type: 'SharedUpdate', relatedEntityId: id(), relatedEntityType: 'Subscription' });

    assert.equal(await Notification.countDocuments({ userId: owner._id }), types.length + 2);
    await assert.rejects(
        () => create({ type: 'sharedupdate' }),
        { name: 'ValidationError' }
    );
});

test('deleteNotificationById deletes only the requested notification', async () => {
    const target = await create();
    const unrelated = await create();

    assert.equal(
        await repo.deleteNotificationById(target._id, owner._id),
        true
    );

    assert.equal(await read(target), null);
    assert.ok(await read(unrelated));
});

test('deleteNotificationById rejects deletion by another user', async () => {
    const notification = await create();

    assert.equal(
        await repo.deleteNotificationById(
            notification._id,
            otherUser._id
        ),
        false
    );

    assert.ok(await read(notification));
});

test('deleteNotificationById returns false for a missing notification', async () => {
    assert.equal(
        await repo.deleteNotificationById(id(), owner._id),
        false
    );
});

test('concurrent deletion of the same notification succeeds only once', async () => {
    const notification = await create();

    const results = await Promise.all([
        repo.deleteNotificationById(notification._id, owner._id),
        repo.deleteNotificationById(notification._id, owner._id),
    ]);

    assert.equal(results.filter(result => result === true).length, 1);
    assert.equal(results.filter(result => result === false).length, 1);

    assert.equal(await read(notification), null);
});

test('deleteAllUserNotifications deletes only the specified user notifications', async () => {
    await create();
    await create();
    await create();

    const unrelated = await create({
        userId: otherUser._id,
    });

    assert.equal(
        await repo.deleteAllUserNotifications(owner._id),
        3
    );

    assert.equal(
        await Notification.countDocuments({ userId: owner._id }),
        0
    );

    assert.ok(await read(unrelated));
    assert.equal(await Notification.countDocuments(), 1);
});

test('deleteAllUserNotifications returns zero when no matches exist', async () => {
    await create();

    assert.equal(
        await repo.deleteAllUserNotifications(id()),
        0
    );

    assert.equal(await Notification.countDocuments(), 1);
});

test('markNotificationEmailSent updates only the requested notification', async () => {
    const notification = await create();
    const unrelated = await create();

    const result = await repo.markNotificationEmailSent(
        notification._id
    );

    assert.equal(result, undefined);

    const saved = await read(notification);

    assert.equal(saved.emailSent, true);
    assert.equal(saved.title, notification.title);
    assert.equal(saved.message, notification.message);
    assert.equal(
        saved.createdAt.getTime(),
        notification.createdAt.getTime()
    );

    assert.equal((await read(unrelated)).emailSent, false);
});

test('markNotificationEmailSent is idempotent', async () => {
    const notification = await create();

    await repo.markNotificationEmailSent(notification._id);
    await repo.markNotificationEmailSent(notification._id);

    assert.equal((await read(notification)).emailSent, true);
    assert.equal(await Notification.countDocuments(), 1);
});

test('markNotificationEmailSent handles missing notifications', async () => {
    const result = await repo.markNotificationEmailSent(id());

    assert.equal(result, undefined);
    assert.equal(await Notification.countDocuments(), 0);
});

test('notification collection contains the required user and date index', async () => {
    const indexes = await Notification.collection.indexes();

    const index = indexes.find(index =>
        JSON.stringify(Object.entries(index.key)) ===
        JSON.stringify([
            ['userId', 1],
            ['createdAt', -1],
        ])
    );

    assert.ok(index, 'Missing userId and createdAt index');
});

test('notification collection contains a unique sparse dedupKey index', async () => {
    const indexes = await Notification.collection.indexes();

    const index = indexes.find(index =>
        JSON.stringify(Object.entries(index.key)) ===
        JSON.stringify([['dedupKey', 1]])
    );

    assert.ok(index, 'Missing dedupKey index');
    assert.equal(index.unique, true);
    assert.equal(index.sparse, true);
});

test('notification collection contains a seven-day TTL index', async () => {
    const indexes = await Notification.collection.indexes();

    const index = indexes.find(index =>
        JSON.stringify(Object.entries(index.key)) ===
        JSON.stringify([['createdAt', 1]]) &&
        index.expireAfterSeconds !== undefined
    );

    assert.ok(index, 'Missing createdAt TTL index');
    assert.equal(index.expireAfterSeconds, TTL_SECONDS);
});
