const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');

const secret = 'local-test-scheduler-secret-0123456789';

process.env.SCHEDULER_MODE = 'external';
process.env.SCHEDULER_SECRET = secret;

const mongoose = require('mongoose');
const app = require('../../../src/app');

const Notification = require('../../../src/models/notification.model');
const Event = require('../../../src/models/scheduler-notification-event.model');
const State = require('../../../src/models/scheduler-state.model');
const emailService = require('../../../src/services-shared/email.service');

const dbName = 'watchdog_test_external_' + randomUUID().replace(/-/g, '');

let server;

before(async () => {
    assert.equal(
        process.env.WATCHDOG_TEST_MONGO_URI,
        'mongodb://127.0.0.1:27017'
    );

    await mongoose.connect(process.env.WATCHDOG_TEST_MONGO_URI, {
        dbName
    });

    await Promise.all([
        Notification.init(),
        Event.init(),
        State.init()
    ]);

    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
});

after(async () => {
    if (server) {
        await new Promise(resolve => server.close(resolve));
    }

    if (mongoose.connection.readyState === 1) {
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase();
    }

    await mongoose.disconnect();
});

async function trigger(authorized = true) {
    const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/v1/internal/jobs/daily`,
        {
            method: 'POST',
            headers: authorized
                ? { Authorization: `Bearer ${secret}` }
                : {}
        }
    );

    return {
        status: response.status,
        body: await response.json()
    };
}

test('Actual external scheduler persists, retries and prevents duplicate notifications', async t => {
    const now = new Date();
    const tomorrow = new Date(Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + 1
    ));

    const userId = new mongoose.Types.ObjectId();

    await mongoose.connection.collection('users').insertOne({
        _id: userId,
        name: 'Scheduler QA',
        email: 'scheduler-qa@example.com',
        emailNotificationsEnabled: true,
        preferredLanguage: 'en',
        createdAt: now,
        updatedAt: now
    });

    await mongoose.connection.collection('products').insertOne({
        userId,
        name: 'Test warranty',
        purchaseDate: now,
        warrantyMonths: 12,
        warrantyEndDate: tomorrow,
        documents: [],
        createdAt: now,
        updatedAt: now
    });

    let attempts = 0;

    t.mock.method(emailService, 'sendEmail', async () => {
        attempts++;

        if (attempts === 1) {
            throw Object.assign(new Error('Simulated mail rejection'), {
                deliveryOutcome: 'not-sent'
            });
        }

        return { accepted: ['scheduler-qa@example.com'] };
    });

    // Unauthorized request cannot change the database.
    assert.equal((await trigger(false)).status, 401);
    assert.equal(await State.countDocuments({}), 0);

    // Daily job succeeds, but email still requires retry.
    assert.equal((await trigger()).status, 503);

    assert.equal(await Notification.countDocuments({}), 1);
    assert.equal(await Event.countDocuments({}), 1);

    const state = await State.findById('daily');

    assert.equal(state.lastCompletedDay, now.toISOString().slice(0, 10));
    assert.equal(state.leaseToken, null);

    const event = await Event.findOne();

    assert.equal(event.deliveryStatus, 'retryable');
    assert.equal(attempts, 1);
    assert.equal((await Notification.findOne()).emailSent, false);

    // Retry delay must be respected.
    assert.equal((await trigger()).status, 503);
    assert.equal(attempts, 1);

    // Simulate passing the retry delay.
    await Event.updateOne(
        { _id: event._id },
        { $set: { nextAttemptAt: new Date(Date.now() - 1000) } }
    );

    const retry = await trigger();

    assert.equal(retry.status, 200);
    assert.equal(retry.body.data.status, 'already-completed');
    assert.equal(attempts, 2);
    assert.equal((await Notification.findOne()).emailSent, true);
    assert.equal((await Event.findOne()).deliveryStatus, 'sent');

    // Repeated requests cannot recreate notifications or send another email.
    assert.equal((await trigger()).status, 200);
    assert.equal(await Notification.countDocuments({}), 1);
    assert.equal(await Event.countDocuments({}), 1);
    assert.equal(attempts, 2);
});
