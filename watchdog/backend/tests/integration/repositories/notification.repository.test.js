
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Notification = require('../../../src/models/notification.model');
const repo = require('../../../src/repositories/notification.repository');

const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;
const TTL_SECONDS = 7 * 24 * 60 * 60;

let owner;
let otherUser;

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
});

beforeEach(async () => {
    assert.equal(mongoose.connection.name, dbName);
    await Notification.deleteMany({});
});

after(async () => {
    try {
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

test('createNotification persists notification data and defaults', async () => {
    const notification = await create();

    const saved = await read(notification);

    assert.ok(saved);
    assert.equal(String(saved.userId), String(owner._id));
    assert.equal(saved.type, 'SubscriptionBilling');
    assert.equal(saved.title, 'Upcoming payment');
    assert.equal(saved.message, notification.message);
    assert.equal(saved.emailSent, false);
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
