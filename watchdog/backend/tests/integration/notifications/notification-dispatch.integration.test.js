
const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Notification = require('../../../src/models/notification.model');
const notificationService = require('../../../src/modules/notifications/notification.service');
const emailService = require('../../../src/services-shared/email.service');

const dbName = `watchdog_test_dispatch_${randomUUID().replaceAll('-', '')}`;
const originalSendEmail = emailService.sendEmail;

let owner;
let sentEmails;

const notificationData = (overrides = {}) => ({
    userId: owner._id,
    type: 'SubscriptionBilling',
    title: 'Upcoming payment',
    message: 'Your subscription payment is approaching',
    ...overrides,
});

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

    await Promise.all([
        User.init(),
        Notification.init(),
    ]);

    owner = await User.create({
        name: 'Owner',
        email: 'owner@example.test',
        passwordHash: '$2b$10$' + 'a'.repeat(53),
        emailNotificationsEnabled: true,
    });
});

beforeEach(async () => {
    assert.equal(mongoose.connection.name, dbName);

    await Notification.deleteMany({});

    sentEmails = [];

    emailService.sendEmail = async payload => {
        sentEmails.push(payload);
    };
});

after(async () => {
    emailService.sendEmail = originalSendEmail;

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

test('concurrent dispatch with the same dedupKey creates one notification and sends one email', async () => {
    const dedupKey = 'concurrent-dispatch';
    const payload = notificationData({ dedupKey });

    const results = await Promise.all(
        Array.from({ length: 10 }, () =>
            notificationService.dispatchNotification(payload)
        )
    );

    const successful = results.filter(result => result !== null);
    const duplicates = results.filter(result => result === null);

    assert.equal(successful.length, 1);
    assert.equal(duplicates.length, 9);

    assert.equal(await Notification.countDocuments(), 1);

    const saved = await Notification.findOne({ dedupKey });

    assert.ok(saved);
    assert.equal(String(saved.userId), String(owner._id));
    assert.equal(String(saved._id), String(successful[0]._id));
    assert.equal(saved.emailSent, true);
    assert.equal(successful[0].emailSent, true);

    assert.deepEqual(sentEmails, [
        {
            to: owner.email,
            subject: payload.title,
            text: payload.message,
        },
    ]);
});

test('concurrent dispatch with different dedupKeys sends an email for each notification', async () => {
    const dedupKeys = [
        'billing-event-1',
        'billing-event-2',
        'billing-event-3',
    ];

    const results = await Promise.all(
        dedupKeys.map(dedupKey =>
            notificationService.dispatchNotification(
                notificationData({ dedupKey })
            )
        )
    );

    assert.ok(results.every(result => result !== null));
    assert.ok(results.every(result => result.emailSent === true));

    const saved = await Notification.find({});

    assert.equal(saved.length, dedupKeys.length);
    assert.equal(sentEmails.length, dedupKeys.length);

    assert.deepEqual(
        saved.map(notification => notification.dedupKey).sort(),
        [...dedupKeys].sort()
    );

    assert.ok(
        saved.every(notification => notification.emailSent === true)
    );

    assert.ok(
        sentEmails.every(email => email.to === owner.email)
    );
});

test('repeated dispatch after email failure does not create duplicate notifications or resend email', async () => {
    const dedupKey = 'failed-email-dispatch';
    const payload = notificationData({ dedupKey });

    let failedAttempts = 0;

    emailService.sendEmail = async () => {
        failedAttempts += 1;
        throw new Error('Simulated email provider failure');
    };

    const first = await notificationService.dispatchNotification(payload);

    assert.ok(first);
    assert.equal(first.emailSent, false);
    assert.equal(failedAttempts, 1);

    const savedAfterFailure = await Notification.findOne({ dedupKey });

    assert.ok(savedAfterFailure);
    assert.equal(savedAfterFailure.emailSent, false);

    emailService.sendEmail = async email => {
        sentEmails.push(email);
    };

    const repeated = await notificationService.dispatchNotification(payload);

    assert.equal(repeated, null);
    assert.equal(await Notification.countDocuments(), 1);
    assert.equal(sentEmails.length, 0);
    assert.equal(failedAttempts, 1);

    const savedAfterRetry = await Notification.findOne({ dedupKey });

    assert.ok(savedAfterRetry);
    assert.equal(
        String(savedAfterRetry._id),
        String(savedAfterFailure._id)
    );
    assert.equal(savedAfterRetry.emailSent, false);
});

async function createRecipient(overrides = {}) {
    return User.create({
        name: 'Recipient',
        email: `recipient.${randomUUID()}@example.test`,
        passwordHash: '$2b$10$' + 'a'.repeat(53),
        emailNotificationsEnabled: true,
        ...overrides,
    });
}

test('dispatch sends the English title and message unchanged and persists emailSent', async () => {
    const recipient = await createRecipient();
    const userEnteredName = 'Cafe Plus & Co. <Family> 2026';
    const payload = {
        userId: recipient._id,
        type: 'SubscriptionBilling',
        title: 'Upcoming subscription billing',
        message: `${userEnteredName} will be billed tomorrow (01/02/2026): ILS 39.90`,
        relatedEntityId: new mongoose.Types.ObjectId(),
        relatedEntityType: 'Subscription',
        dedupKey: `billing-content-${randomUUID()}`,
    };

    const created = await notificationService.dispatchNotification(payload);

    assert.equal(created.emailSent, true);
    assert.deepEqual(sentEmails, [
        { to: recipient.email, subject: payload.title, text: payload.message },
    ]);
    const saved = await Notification.findById(created._id).lean();
    assert.equal(saved.emailSent, true);
    assert.equal(saved.isRead, false);
    assert.equal(saved.message, payload.message);
    assert.equal(saved.relatedEntityType, 'Subscription');
});

test('dispatch stores the notification without email when the user opted out', async () => {
    const recipient = await createRecipient({ emailNotificationsEnabled: false });

    const created = await notificationService.dispatchNotification(
        notificationData({ userId: recipient._id, type: 'WarrantyExpiring' })
    );

    assert.ok(created);
    assert.equal(created.emailSent, false);
    assert.equal(sentEmails.length, 0);
    const saved = await Notification.findById(created._id).lean();
    assert.equal(saved.emailSent, false);
    assert.equal(String(saved.userId), String(recipient._id));
});

test('dispatch logs an email provider failure without throwing to the caller', async (t) => {
    const recipient = await createRecipient();
    const errorLog = t.mock.method(console, 'error', () => {});
    emailService.sendEmail = async () => {
        throw new Error('Simulated SMTP outage');
    };

    const created = await notificationService.dispatchNotification(
        notificationData({ userId: recipient._id, type: 'OfferEnding' })
    );

    assert.ok(created);
    assert.equal(created.emailSent, false);
    assert.equal((await Notification.findById(created._id).lean()).emailSent, false);
    assert.equal(errorLog.mock.callCount(), 1);
    assert.deepEqual(errorLog.mock.calls[0].arguments, [
        'Failed to send notification email:',
        'Simulated SMTP outage',
    ]);
});

test('dispatch for a nonexistent user skips email delivery and does not throw', async () => {
    const missingUserId = new mongoose.Types.ObjectId();

    const created = await notificationService.dispatchNotification(
        notificationData({ userId: missingUserId })
    );

    assert.ok(created);
    assert.equal(created.emailSent, false);
    assert.equal(sentEmails.length, 0);
    assert.equal((await Notification.findById(created._id).lean()).emailSent, false);
});

test(
    'dispatch for a user without an email address does not attempt delivery',
    async () => {
        const { insertedId } = await User.collection.insertOne({
            name: 'Legacy Without Email',
            passwordHash: '$2b$10$' + 'a'.repeat(53),
            emailNotificationsEnabled: true,
        });

        const created = await notificationService.dispatchNotification(
            notificationData({ userId: insertedId })
        );

        assert.ok(created);
        assert.equal(sentEmails.length, 0);
        assert.equal(created.emailSent, false);
        assert.equal((await Notification.findById(created._id).lean()).emailSent, false);
    }
);
