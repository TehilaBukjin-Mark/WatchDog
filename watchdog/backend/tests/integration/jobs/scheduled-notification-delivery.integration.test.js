const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const Notification = require('../../../src/models/notification.model');
const Event = require('../../../src/models/scheduler-notification-event.model');
const events = require('../../../src/repositories/scheduler-notification-event.repository');
const service = require('../../../src/modules/notifications/scheduled-notification.service');
const notificationService = require('../../../src/modules/notifications/notification.service');

const dbName = 'watchdog_test_delivery_' +
    randomUUID().replace(/-/g, '');

const base = new Date();
base.setUTCHours(1, 0, 0, 0);

const at = minutes => new Date(base.getTime() + minutes * 60000);
const clock = minutes => () => at(minutes);

before(async () => {
    assert.equal(
        process.env.WATCHDOG_TEST_MONGO_URI,
        'mongodb://127.0.0.1:27017'
    );

    await mongoose.connect(process.env.WATCHDOG_TEST_MONGO_URI, {
        dbName
    });

    await Promise.all([Notification.init(), Event.init()]);
});

beforeEach(async () => {
    await Promise.all([
        Notification.deleteMany({}),
        Event.deleteMany({})
    ]);
});

after(async () => {
    if (mongoose.connection.readyState === 1) {
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase();
    }

    await mongoose.disconnect();
});

function data() {
    return {
        userId: new mongoose.Types.ObjectId(),
        type: 'SubscriptionBilling',
        title: 'Upcoming subscription billing',
        message: 'Test notification',
        dedupKey: 'test-event'
    };
}

async function dispatch(payload = data()) {
    return service.dispatchScheduledNotification(payload, {
        clock: clock(0)
    });
}

test('Concurrent dispatch and email processing do not duplicate delivery', async t => {
    const send = t.mock.method(
        notificationService, 'sendNotificationEmail', async () => 'sent'
    );

    const payload = data();

    await Promise.all(Array.from({ length: 10 }, () => dispatch(payload)));

    assert.equal(await Notification.countDocuments({}), 1);
    assert.equal(await Event.countDocuments({}), 1);

    await Promise.all([
        service.processPendingEmails({ clock: clock(0) }),
        service.processPendingEmails({ clock: clock(0) })
    ]);

    assert.equal(send.mock.calls.length, 1);
    assert.equal((await Notification.findOne()).emailSent, true);
    assert.equal((await events.findByKey(payload.dedupKey)).deliveryStatus, 'sent');

    await Notification.deleteMany({});
    await dispatch(payload);
    await service.processPendingEmails({ clock: clock(1) });

    assert.equal(await Notification.countDocuments({}), 0);
    assert.equal(send.mock.calls.length, 1);
});

test('Failed email retries only after the configured delay', async t => {
    let calls = 0;

    t.mock.method(notificationService, 'sendNotificationEmail', async () => {
        return ++calls === 1 ? 'retryable' : 'sent';
    });

    await dispatch();

    await service.processPendingEmails({ clock: clock(0) });
    await service.processPendingEmails({ clock: clock(5) });

    assert.equal(calls, 1);
    assert.equal((await events.findByKey('test-event')).deliveryStatus, 'retryable');

    await service.processPendingEmails({ clock: clock(11) });

    assert.equal(calls, 2);
    assert.equal((await events.findByKey('test-event')).deliveryStatus, 'sent');
    assert.equal((await Notification.findOne()).emailSent, true);
});

test('Retry limit stops repeated failures', async t => {
    const send = t.mock.method(
        notificationService, 'sendNotificationEmail', async () => 'retryable'
    );

    await dispatch();

    for (const minutes of [0, 11, 22, 33]) {
        await service.processPendingEmails({ clock: clock(minutes) });
    }

    const event = await events.findByKey('test-event');

    assert.equal(send.mock.calls.length, 3);
    assert.equal(event.attempts, 3);
    assert.equal(event.deliveryStatus, 'exhausted');
});

test('Uncertain delivery is never automatically repeated', async t => {
    const send = t.mock.method(
        notificationService, 'sendNotificationEmail', async () => 'uncertain'
    );

    await dispatch();

    await service.processPendingEmails({ clock: clock(0) });
    await service.processPendingEmails({ clock: clock(30) });

    assert.equal(send.mock.calls.length, 1);
    assert.equal((await events.findByKey('test-event')).deliveryStatus, 'uncertain');
});

test('Crash during delivery is recovered without unsafe resend', async t => {
    const send = t.mock.method(
        notificationService, 'sendNotificationEmail', async () => 'sent'
    );

    await dispatch();

    await events.claimDelivery({
        key: 'test-event',
        token: 'crashed-worker',
        now: at(0)
    });

    await service.processPendingEmails({ clock: clock(11) });

    assert.equal(send.mock.calls.length, 0);
    assert.equal((await events.findByKey('test-event')).deliveryStatus, 'uncertain');
});

test('Expired reminder is not emailed with stale wording', async t => {
    const send = t.mock.method(
        notificationService, 'sendNotificationEmail', async () => 'sent'
    );

    await dispatch();

    await service.processPendingEmails({ clock: clock(1440) });

    assert.equal(send.mock.calls.length, 0);
    assert.equal((await events.findByKey('test-event')).deliveryStatus, 'expired');
});

test('Legacy emailSent=false is not treated as permission to resend', async t => {
    const send = t.mock.method(
        notificationService, 'sendNotificationEmail', async () => 'sent'
    );

    const payload = data();

    await Notification.create(payload);
    await dispatch(payload);

    await service.processPendingEmails({ clock: clock(0) });

    assert.equal(send.mock.calls.length, 0);
    assert.equal((await events.findByKey('test-event')).deliveryStatus, 'uncertain');
});

test('Deletion before event binding does not recreate notification', async () => {
    const payload = data();

    await events.reserve(payload.dedupKey, at(0));

    const notification = await Notification.create({
        ...payload,
        schedulerTracked: true
    });

    await notificationService.deleteNotification(
        notification._id,
        payload.userId
    );

    await dispatch(payload);

    assert.equal(await Notification.countDocuments({}), 0);

    const event = await events.findByKey(payload.dedupKey);

    assert.equal(String(event.notificationId), String(notification._id));
    assert.equal(event.deliveryStatus, 'skipped');
});

test('Delete all preserves scheduled notification history', async () => {
    const payload = data();

    await events.reserve(payload.dedupKey, at(0));

    await Notification.create({
        ...payload,
        schedulerTracked: true
    });

    const { dedupKey, ...regular } = payload;

    await Notification.create({
        ...regular,
        title: 'Regular notification'
    });

    assert.equal(
        await notificationService.deleteAllNotifications(payload.userId),
        2
    );

    await dispatch(payload);

    assert.equal(await Notification.countDocuments({}), 0);
    assert.equal(
        (await events.findByKey(payload.dedupKey)).deliveryStatus,
        'skipped'
    );
});

test('Old uncertain creation does not risk creating a duplicate', async () => {
    const payload = data();

    await events.reserve(payload.dedupKey, at(0));

    await Event.collection.updateOne(
        { _id: payload.dedupKey },
        { $set: { createdAt: new Date(at(0).getTime() - 8 * 86400000) } }
    );

    await dispatch(payload);

    assert.equal(await Notification.countDocuments({}), 0);
    assert.equal(
        (await events.findByKey(payload.dedupKey)).deliveryStatus,
        'uncertain'
    );
});
