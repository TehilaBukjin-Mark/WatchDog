const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const env = require('../../../src/config/env');
const app = require('../../../src/app');
const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const Product = require('../../../src/models/product.model');
const Notification = require('../../../src/models/notification.model');
const emailService = require('../../../src/services-shared/email.service');
const notificationService = require('../../../src/modules/notifications/notification.service');
const scheduler = require('../../../src/jobs/scheduler');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const GUEST_EMAIL = 'unregistered.guest@example.test';

describe('Shared subscription notification flows - end to end (Issue 6.7)', () => {
    const dbName = `watchdog_test_shared_flows_${randomUUID().replaceAll('-', '')}`;
    const originalSendEmail = emailService.sendEmail;
    const originalDispatch = notificationService.dispatchNotification;

    let server;
    let baseUrl;
    let owner;
    let dana;
    let noa;
    let outsider;
    let sentEmails;

    function token(user) {
        return jwt.sign({ userId: String(user._id) }, env.jwtSecret, { expiresIn: '1h' });
    }

    async function request(method, endpoint, user, body) {
        const response = await fetch(`${baseUrl}/api/v1/subscriptions${endpoint}`, {
            method,
            headers: {
                Authorization: `Bearer ${token(user)}`,
                'Content-Type': 'application/json',
            },
            body: body === undefined ? undefined : JSON.stringify(body),
        });
        return { status: response.status, body: await response.json() };
    }

    async function createSubscription(participantEmails = []) {
        const result = await request('POST', '', owner, {
            name: 'Family Streaming Plan',
            category: 'Streaming',
            price: 90,
            currency: 'ILS',
            frequency: 'monthly',
            originalBillingDate: '2026-01-15T00:00:00.000Z',
            participantEmails,
        });
        assert.equal(result.status, 201, JSON.stringify(result.body));
        return result.body.data;
    }

    async function acceptInvitation(subscriptionId, user) {
        const result = await request('PATCH', `/${subscriptionId}/participants/invitation`, user, {
            action: 'accept',
        });
        assert.equal(result.status, 200, JSON.stringify(result.body));
    }

    async function createSharedWithAcceptedDana() {
        const subscription = await createSubscription([dana.email, noa.email, GUEST_EMAIL]);
        await acceptInvitation(subscription._id, dana);
        await clearNotifications();
        return subscription;
    }

    async function clearNotifications() {
        await Notification.deleteMany({});
        sentEmails.length = 0;
    }

    async function findNotifications(subscriptionId, type) {
        return Notification.find({ relatedEntityId: subscriptionId, type }).lean();
    }

    function recipientIds(notifications) {
        return notifications.map((notification) => String(notification.userId)).sort();
    }

    function idsOf(...users) {
        return users.map((user) => String(user._id)).sort();
    }

    function failAllNotificationDelivery(t) {
        const errorLog = t.mock.method(console, 'error', () => {});
        notificationService.dispatchNotification = async () => {
            throw new Error('Simulated notification store outage');
        };
        emailService.sendEmail = async () => {
            throw new Error('Simulated email provider outage');
        };
        return errorLog;
    }

    before(async () => {
        const uri = process.env.WATCHDOG_TEST_MONGO_URI;
        assert.ok(uri, 'WATCHDOG_TEST_MONGO_URI is required');
        assert.match(uri, /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/);
        assert.equal(mongoose.connection.readyState, 0);

        await mongoose.connect(uri, { dbName });
        assert.equal(mongoose.connection.name, dbName);
        await Promise.all([User.init(), Subscription.init(), Product.init(), Notification.init()]);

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
        await Promise.all([
            User.deleteMany({}),
            Subscription.deleteMany({}),
            Product.deleteMany({}),
            Notification.deleteMany({}),
        ]);

        sentEmails = [];
        emailService.sendEmail = async (email) => {
            sentEmails.push(email);
        };
        notificationService.dispatchNotification = originalDispatch;

        [owner, dana, noa, outsider] = await User.create(
            ['owner', 'dana', 'noa', 'outsider'].map((name) => ({
                name,
                email: `${name}.flows@example.test`,
                passwordHash: 'hashed_pw',
                emailNotificationsEnabled: true,
            }))
        );
    });

    afterEach(() => {
        emailService.sendEmail = originalSendEmail;
        notificationService.dispatchNotification = originalDispatch;
        scheduler.stopScheduler();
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

    describe('create shared subscription', () => {
        it('uses a timestamped invite dedupKey and never invites the owner', async () => {
            const subscription = await createSubscription([dana.email, owner.email, GUEST_EMAIL]);

            const invites = await findNotifications(subscription._id, 'SharedInvite');
            assert.deepEqual(recipientIds(invites), idsOf(dana));
            assert.match(
                invites[0].dedupKey,
                new RegExp(`^invite:${subscription._id}:${dana.email.replaceAll('.', '\\.')}:\\d+$`)
            );
            assert.equal(await Notification.countDocuments({ userId: owner._id }), 0);
            assert.ok(sentEmails.every((email) => email.to !== owner.email));
        });
    });

    describe('add participants', () => {
        it('invites only new pending participants once, even with duplicate emails in one request', async () => {
            const subscription = await createSubscription([dana.email, noa.email]);
            await acceptInvitation(subscription._id, dana);
            await clearNotifications();

            const result = await request('POST', `/${subscription._id}/participants`, owner, {
                emails: [outsider.email, outsider.email.toUpperCase(), ` ${outsider.email} `, GUEST_EMAIL],
            });

            assert.equal(result.status, 201, JSON.stringify(result.body));
            const invites = await findNotifications(subscription._id, 'SharedInvite');
            assert.deepEqual(recipientIds(invites), idsOf(outsider));
            assert.deepEqual(
                sentEmails.map((email) => email.to).sort(),
                [GUEST_EMAIL, outsider.email].sort()
            );
            assert.equal(await Notification.countDocuments({ userId: { $in: [dana._id, noa._id, owner._id] } }), 0);
        });

        it('does not invite the owner when a personal subscription becomes shared', async () => {
            const subscription = await createSubscription();

            const result = await request('POST', `/${subscription._id}/participants`, owner, {
                emails: [dana.email],
            });

            assert.equal(result.status, 201, JSON.stringify(result.body));
            const invites = await findNotifications(subscription._id, 'SharedInvite');
            assert.deepEqual(recipientIds(invites), idsOf(dana));
        });
    });

    describe('update subscription', () => {
        it('sends SharedUpdate without a dedupKey to registered participants only', async () => {
            const subscription = await createSharedWithAcceptedDana();

            const result = await request('PUT', `/${subscription._id}`, owner, { price: 120 });

            assert.equal(result.status, 200, JSON.stringify(result.body));
            const updates = await findNotifications(subscription._id, 'SharedUpdate');
            assert.deepEqual(recipientIds(updates), idsOf(dana, noa));
            for (const update of updates) {
                assert.equal(update.dedupKey ?? null, null);
            }
            assert.ok(sentEmails.every((email) => email.to !== GUEST_EMAIL));
            assert.ok(sentEmails.every((email) => email.to !== owner.email));
        });

        it('allows repeated SharedUpdate notifications for consecutive updates', async () => {
            const subscription = await createSharedWithAcceptedDana();

            await request('PUT', `/${subscription._id}`, owner, { price: 120 });
            await request('PUT', `/${subscription._id}`, owner, { price: 130 });

            const updates = await findNotifications(subscription._id, 'SharedUpdate');
            assert.equal(updates.filter((update) => String(update.userId) === String(dana._id)).length, 2);
        });

        it('sends no notification when a personal subscription is updated', async () => {
            const subscription = await createSubscription();
            await clearNotifications();

            const result = await request('PUT', `/${subscription._id}`, owner, { price: 120 });

            assert.equal(result.status, 200, JSON.stringify(result.body));
            assert.equal(await Notification.countDocuments({}), 0);
            assert.equal(sentEmails.length, 0);
        });
    });

    describe('cancel subscription', () => {
        it('notifies participants once and the scheduler adds no cancel or billing duplicates', async () => {
            const subscription = await createSharedWithAcceptedDana();

            const result = await request('PATCH', `/${subscription._id}/cancel`, owner);
            assert.equal(result.status, 200, JSON.stringify(result.body));

            const stored = await Subscription.findById(subscription._id).lean();
            const dayBeforeBilling = new Date(stored.nextBillingDate.getTime() - MS_PER_DAY);
            await scheduler.runDailyJobs(dayBeforeBilling);
            await scheduler.runDailyJobs(dayBeforeBilling);

            const updates = await findNotifications(subscription._id, 'SharedUpdate');
            assert.deepEqual(recipientIds(updates), idsOf(dana, noa));
            assert.equal(await Notification.countDocuments({ relatedEntityId: subscription._id }), 2);
            assert.equal(await Notification.countDocuments({ userId: owner._id }), 0);
        });
    });

    describe('payment status changes', () => {
        it('notifies the owner and other accepted participants on each real change in both directions', async () => {
            const subscription = await createSubscription([dana.email, noa.email, outsider.email, GUEST_EMAIL]);
            await acceptInvitation(subscription._id, dana);
            await acceptInvitation(subscription._id, noa);
            await clearNotifications();
            const endpoint = `/${subscription._id}/participants/payment`;

            assert.equal((await request('PATCH', endpoint, dana, { paymentStatus: 'Paid' })).status, 200);
            assert.equal((await request('PATCH', endpoint, dana, { paymentStatus: 'Paid' })).status, 200);
            assert.equal((await request('PATCH', endpoint, dana, { paymentStatus: 'Unpaid' })).status, 200);
            assert.equal((await request('PATCH', endpoint, dana, { paymentStatus: 'Unpaid' })).status, 200);

            const updates = await findNotifications(subscription._id, 'SharedUpdate');
            assert.deepEqual(recipientIds(updates), idsOf(owner, owner, noa, noa));
            assert.equal(await Notification.countDocuments({ userId: { $in: [dana._id, outsider._id] } }), 0);
            assert.ok(sentEmails.every((email) => email.to !== GUEST_EMAIL));

            const stored = await Subscription.findById(subscription._id).lean();
            const participant = stored.participants.find((entry) => String(entry.userId) === String(dana._id));
            assert.equal(participant.paymentStatus, 'Unpaid');
            assert.equal(participant.paidAt, null);
        });
    });

    describe('remove participant and leave', () => {
        it('removes an unregistered participant without notifications or errors', async (t) => {
            const errorLog = t.mock.method(console, 'error');
            const subscription = await createSharedWithAcceptedDana();

            const result = await request(
                'DELETE',
                `/${subscription._id}/participants/${encodeURIComponent(GUEST_EMAIL)}`,
                owner
            );

            assert.equal(result.status, 200, JSON.stringify(result.body));
            assert.equal(await Notification.countDocuments({}), 0);
            assert.equal(sentEmails.length, 0);
            assert.equal(errorLog.mock.callCount(), 0);
            const stored = await Subscription.findById(subscription._id).lean();
            assert.ok(stored.participants.every((entry) => entry.email !== GUEST_EMAIL));
        });

        it('notifies a removed pending registered participant', async () => {
            const subscription = await createSharedWithAcceptedDana();

            const result = await request('DELETE', `/${subscription._id}/participants/${noa._id}`, owner);

            assert.equal(result.status, 200, JSON.stringify(result.body));
            const updates = await findNotifications(subscription._id, 'SharedUpdate');
            assert.deepEqual(recipientIds(updates), idsOf(noa));
            assert.match(updates[0].message, /Family Streaming Plan/);
        });

        it('notifies the remaining accepted members when an accepted participant leaves', async () => {
            const subscription = await createSubscription([dana.email, noa.email, outsider.email]);
            await acceptInvitation(subscription._id, dana);
            await acceptInvitation(subscription._id, noa);
            await clearNotifications();

            const result = await request('DELETE', `/${subscription._id}/participants/${dana._id}`, dana);

            assert.equal(result.status, 200, JSON.stringify(result.body));
            const updates = await findNotifications(subscription._id, 'SharedUpdate');
            assert.deepEqual(recipientIds(updates), idsOf(owner, noa));
            assert.equal(await Notification.countDocuments({ userId: { $in: [dana._id, outsider._id] } }), 0);
        });

        it('rejects owner removal with OWNER_CANNOT_LEAVE and sends nothing', async () => {
            const subscription = await createSharedWithAcceptedDana();

            const result = await request('DELETE', `/${subscription._id}/participants/${owner._id}`, owner);

            assert.equal(result.status, 422);
            assert.equal(result.body.success, false);
            assert.equal(result.body.error.code, 'OWNER_CANNOT_LEAVE');
            assert.equal(await Notification.countDocuments({}), 0);
            const stored = await Subscription.findById(subscription._id).lean();
            assert.ok(stored.participants.some((entry) => String(entry.userId) === String(owner._id)));
        });
    });

    describe('non-rollback resilience when notification delivery fails', () => {
        it('commits create, add, update, payment, removal and cancel despite dispatch and email failures', async (t) => {
            const subscription = await createSubscription([dana.email]);
            await acceptInvitation(subscription._id, dana);
            await clearNotifications();
            const errorLog = failAllNotificationDelivery(t);

            const created = await request('POST', '', owner, {
                name: 'Resilient Shared Plan',
                category: 'Software',
                price: 50,
                currency: 'USD',
                frequency: 'monthly',
                originalBillingDate: '2026-01-10T00:00:00.000Z',
                participantEmails: [noa.email, GUEST_EMAIL],
            });
            assert.equal(created.status, 201, JSON.stringify(created.body));
            assert.ok(await Subscription.findById(created.body.data._id));

            const added = await request('POST', `/${subscription._id}/participants`, owner, {
                emails: [noa.email, outsider.email],
            });
            assert.equal(added.status, 201, JSON.stringify(added.body));

            const updated = await request('PUT', `/${subscription._id}`, owner, { price: 140 });
            assert.equal(updated.status, 200, JSON.stringify(updated.body));

            const paid = await request('PATCH', `/${subscription._id}/participants/payment`, dana, {
                paymentStatus: 'Paid',
            });
            assert.equal(paid.status, 200, JSON.stringify(paid.body));

            const removed = await request('DELETE', `/${subscription._id}/participants/${outsider._id}`, owner);
            assert.equal(removed.status, 200, JSON.stringify(removed.body));

            const beforeCancel = await Subscription.findById(subscription._id).lean();
            assert.equal(beforeCancel.price, 140);
            assert.deepEqual(
                beforeCancel.participants.map((entry) => entry.email).sort(),
                [dana.email, noa.email, owner.email].sort()
            );
            const danaEntry = beforeCancel.participants.find((entry) => entry.email === dana.email);
            assert.equal(danaEntry.paymentStatus, 'Paid');

            const canceled = await request('PATCH', `/${subscription._id}/cancel`, owner);
            assert.equal(canceled.status, 200, JSON.stringify(canceled.body));

            const afterCancel = await Subscription.findById(subscription._id).lean();
            assert.equal(afterCancel.status, 'Canceled');
            assert.ok(afterCancel.canceledAt);
            assert.ok(afterCancel.participants.every((entry) => entry.invitationStatus === 'Accepted'),
                'Cancellation withdraws pending invitations');
            assert.equal(await Notification.countDocuments({}), 0);
            assert.ok(errorLog.mock.callCount() > 0, 'Delivery failures must be logged');
        });
    });
});
