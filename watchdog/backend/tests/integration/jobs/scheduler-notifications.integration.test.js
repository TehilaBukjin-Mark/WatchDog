const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const Product = require('../../../src/models/product.model');
const Notification = require('../../../src/models/notification.model');
const productRepository = require('../../../src/repositories/product.repository');
const emailService = require('../../../src/services-shared/email.service');
const notificationService = require('../../../src/modules/notifications/notification.service');
const scheduler = require('../../../src/jobs/scheduler');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const PASSWORD_HASH = '$2a$12$hashedpasswordvalue1234567890';

describe('Scheduler notification windows and content (Issue 6.7)', () => {
    const dbName = `watchdog_test_sched_notif_${randomUUID().replaceAll('-', '')}`;
    const originalSendEmail = emailService.sendEmail;
    const originalDispatch = notificationService.dispatchNotification;
    const originalFindWarranty = productRepository.findProductsWarrantyEndingBetween;

    let owner;
    let accepted;
    let pending;
    let sentEmails;

    function createSubscription(overrides = {}) {
        return Subscription.create({
            ownerUserId: owner._id,
            name: 'Scheduler Plan',
            category: 'Software',
            price: 90,
            currency: 'ILS',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-01-11T00:00:00.000Z'),
            nextBillingDate: new Date('2026-03-11T00:00:00.000Z'),
            status: 'Active',
            offer: null,
            participants: [],
            ...overrides,
        });
    }

    function offerEndingOn(endDate, type = 'freeTrial') {
        return {
            type,
            startDate: new Date('2026-02-01T00:00:00.000Z'),
            endDate,
            price: type === 'freeTrial' ? 0 : 45,
            currency: 'ILS',
            frequency: 'monthly',
        };
    }

    function sharedParticipants() {
        return [
            { userId: owner._id, email: owner.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid', paidAt: null },
            { userId: accepted._id, email: accepted.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid', paidAt: null },
            { userId: pending._id, email: pending.email, invitationStatus: 'Pending', paymentStatus: 'Unpaid', paidAt: null },
            { userId: null, email: 'unlinked.scheduler@example.test', invitationStatus: 'Pending', paymentStatus: 'Unpaid', paidAt: null },
        ];
    }

    function createProduct(name, warrantyEndDate) {
        return Product.create({
            userId: owner._id,
            name,
            purchaseDate: new Date('2025-01-01T00:00:00.000Z'),
            warrantyEndDate,
            storeName: 'Test Store',
        });
    }

    async function dedupKeysOfType(type) {
        const notifications = await Notification.find({ type }).lean();
        return notifications.map((notification) => notification.dedupKey).sort();
    }

    before(async () => {
        const uri = process.env.WATCHDOG_TEST_MONGO_URI;
        assert.ok(uri, 'WATCHDOG_TEST_MONGO_URI is required');
        assert.match(uri, /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/);
        assert.equal(mongoose.connection.readyState, 0);

        await mongoose.connect(uri, { dbName });
        assert.equal(mongoose.connection.name, dbName);
        await Promise.all([User.init(), Subscription.init(), Product.init(), Notification.init()]);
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
        emailService.sendEmail = async (payload) => {
            sentEmails.push(payload);
        };

        [owner, accepted, pending] = await User.create(
            ['owner', 'accepted', 'pending'].map((name) => ({
                name: `${name} user`,
                email: `${name}.window@example.test`,
                passwordHash: PASSWORD_HASH,
                emailNotificationsEnabled: true,
            }))
        );
    });

    afterEach(() => {
        scheduler.stopScheduler();
        emailService.sendEmail = originalSendEmail;
        notificationService.dispatchNotification = originalDispatch;
        productRepository.findProductsWarrantyEndingBetween = originalFindWarranty;
    });

    after(async () => {
        try {
            if (mongoose.connection.readyState === 1 && mongoose.connection.name === dbName) {
                await mongoose.connection.dropDatabase();
            }
        } finally {
            await mongoose.disconnect();
        }
    });

    describe('SubscriptionBilling', () => {
        it('fires only for Active and Introductory subscriptions billed tomorrow and is idempotent', async () => {
            const now = new Date('2026-03-10T08:00:00.000Z');
            const activeTomorrow = await createSubscription({ name: 'Active Tomorrow' });
            const introductoryLateTomorrow = await createSubscription({
                name: 'Introductory Tomorrow',
                status: 'Introductory',
                nextBillingDate: new Date('2026-03-11T23:30:00.000Z'),
                offer: offerEndingOn(new Date('2026-06-01T00:00:00.000Z'), 'introductoryPrice'),
            });
            await createSubscription({
                name: 'Canceled Tomorrow',
                status: 'Canceled',
                canceledAt: new Date('2026-03-01T00:00:00.000Z'),
            });
            await createSubscription({
                name: 'Trial Tomorrow',
                status: 'Trial',
                offer: offerEndingOn(new Date('2026-03-20T00:00:00.000Z')),
            });
            await createSubscription({ name: 'Billed Today', nextBillingDate: new Date('2026-03-10T12:00:00.000Z') });
            await createSubscription({ name: 'Billed In Two Days', nextBillingDate: new Date('2026-03-12T00:00:00.000Z') });
            await createSubscription({ name: 'Billed In The Past', nextBillingDate: new Date('2026-03-05T00:00:00.000Z') });

            const first = await scheduler.processNotifications(now);
            const second = await scheduler.processNotifications(new Date('2026-03-10T20:00:00.000Z'));

            assert.equal(first.billingAlerts, 2);
            assert.equal(second.billingAlerts, 0);
            assert.deepEqual(await dedupKeysOfType('SubscriptionBilling'), [
                `billing:${activeTomorrow._id}:${owner._id}:2026-03-10`,
                `billing:${introductoryLateTomorrow._id}:${owner._id}:2026-03-10`,
            ].sort());
            assert.equal(sentEmails.length, 2);
        });

        it('reminds one day before a month-end billing date clamped to February', async () => {
            const sub = await createSubscription({
                name: 'Month End Plan',
                originalBillingDate: new Date('2026-01-31T00:00:00.000Z'),
                nextBillingDate: new Date('2026-01-31T00:00:00.000Z'),
            });

            await scheduler.runDailyJobs(new Date('2026-01-31T08:00:00.000Z'));
            const rolled = await Subscription.findById(sub._id).lean();
            assert.equal(rolled.nextBillingDate.toISOString(), '2026-02-28T00:00:00.000Z');

            await scheduler.processNotifications(new Date('2026-02-26T08:00:00.000Z'));
            assert.equal(await Notification.countDocuments({ type: 'SubscriptionBilling' }), 0);

            await scheduler.processNotifications(new Date('2026-02-27T08:00:00.000Z'));
            const reminders = await Notification.find({ type: 'SubscriptionBilling' }).lean();
            assert.equal(reminders.length, 1);
            assert.equal(reminders[0].dedupKey, `billing:${sub._id}:${owner._id}:2026-02-27`);
            assert.match(reminders[0].message, /28\/02\/2026/);
        });

        it('reminds one day before a leap-year February 29 billing date', async () => {
            const sub = await createSubscription({
                name: 'Leap Year Plan',
                originalBillingDate: new Date('2028-01-31T00:00:00.000Z'),
                nextBillingDate: new Date('2028-01-31T00:00:00.000Z'),
            });

            await scheduler.runDailyJobs(new Date('2028-01-31T08:00:00.000Z'));
            assert.equal(
                (await Subscription.findById(sub._id).lean()).nextBillingDate.toISOString(),
                '2028-02-29T00:00:00.000Z'
            );

            await scheduler.processNotifications(new Date('2028-02-28T08:00:00.000Z'));
            assert.deepEqual(await dedupKeysOfType('SubscriptionBilling'), [
                `billing:${sub._id}:${owner._id}:2028-02-28`,
            ]);
        });

        it('finds annual installments outside the renewal date and does not remind after the last installment', async () => {
            const sub = await createSubscription({
                name: 'Installment Plan',
                price: 1200,
                frequency: 'yearly',
                installmentsCount: 6,
                originalBillingDate: new Date('2026-01-31T00:00:00Z'),
                nextBillingDate: new Date('2027-01-31T00:00:00Z'),
            });
            const first = await scheduler.processNotifications(new Date('2026-02-27T08:00:00Z'));
            const repeated = await scheduler.processNotifications(new Date('2026-02-27T20:00:00Z'));
            assert.equal(first.billingAlerts, 1);
            assert.equal(repeated.billingAlerts, 0);
            const reminder = await Notification.findOne({ type: 'SubscriptionBilling' }).lean();
            assert.equal(reminder.dedupKey, `billing:${sub._id}:${owner._id}:2026-02-27`);
            assert.match(reminder.message, /28\/02\/2026.*ILS 200\.00/);
            const noPayment = await scheduler.processNotifications(new Date('2026-07-30T08:00:00Z'));
            assert.equal(noPayment.billingAlerts, 0);
            const renewed = await scheduler.processNotifications(new Date('2027-01-30T08:00:00Z'));
            assert.equal(renewed.billingAlerts, 1);
            const renewalReminder = await Notification.findOne({
                dedupKey: `billing:${sub._id}:${owner._id}:2027-01-30`,
            }).lean();
            assert.match(renewalReminder.message, /ILS 200\.00/);
        });

        it('notifies only accepted users of their share of a shared annual installment', async () => {
            const sub = await createSubscription({
                price: 1200,
                frequency: 'yearly',
                installmentsCount: 12,
                originalBillingDate: new Date('2026-01-11T00:00:00Z'),
                nextBillingDate: new Date('2027-01-11T00:00:00Z'),
                participants: sharedParticipants(),
            });
            const result = await scheduler.processNotifications(new Date('2026-03-10T08:00:00Z'));
            assert.equal(result.billingAlerts, 2);
            const reminders = await Notification.find({ relatedEntityId: sub._id, type: 'SubscriptionBilling' }).lean();
            assert.deepEqual(reminders.map((r) => String(r.userId)).sort(), [String(owner._id), String(accepted._id)].sort());
            assert.match(reminders.find((r) => String(r.userId) === String(owner._id)).message,
                /total ILS 100\.00, your share ILS 50\.00/);
            assert.match(reminders.find((r) => String(r.userId) === String(accepted._id)).message,
                /transfer your share of ILS 50\.00/);
        });

        it('finds upcoming regular charges after a completed offer even if its cached date is stale', async () => {
            const sub = await createSubscription({
                name: 'Former Weekly Offer',
                price: 90,
                currency: 'ILS',
                nextBillingDate: new Date('2026-03-08T00:00:00Z'),
                lastCompletedOffer: {
                    type: 'introductoryPrice',
                    startDate: new Date('2026-01-11T00:00:00Z'),
                    endDate: new Date('2026-03-05T00:00:00Z'),
                    price: 7, currency: 'USD', frequency: 'weekly',
                },
            });
            assert.equal((await scheduler.processNotifications(new Date('2026-03-07T08:00:00Z'))).billingAlerts, 0);
            assert.equal((await scheduler.processNotifications(new Date('2026-03-10T08:00:00Z'))).billingAlerts, 1);
            const reminder = await Notification.findOne({ relatedEntityId: sub._id, type: 'SubscriptionBilling' }).lean();
            assert.match(reminder.message, /11\/03\/2026.*ILS 90\.00/);
        });

        it(
            'tells the owner the total and personal share and asks accepted participants to transfer their share',
            async () => {
                const sub = await createSubscription({ name: 'Shared Billing Plan', participants: sharedParticipants() });

                await scheduler.processNotifications(new Date('2026-03-10T08:00:00.000Z'));

                const reminders = await Notification.find({ type: 'SubscriptionBilling' }).lean();
                assert.deepEqual(
                    reminders.map((reminder) => String(reminder.userId)).sort(),
                    [String(owner._id), String(accepted._id)].sort()
                );
                const ownerReminder = reminders.find((reminder) => String(reminder.userId) === String(owner._id));
                const participantReminder = reminders.find((reminder) => String(reminder.userId) === String(accepted._id));
                assert.match(ownerReminder.message, /90\.00/);
                assert.match(ownerReminder.message, /45\.00/);
                assert.match(participantReminder.message, /45\.00/);
                assert.match(participantReminder.message, /transfer/i);
                assert.notEqual(ownerReminder.message, participantReminder.message);
                assert.equal(String(ownerReminder.relatedEntityId), String(sub._id));
            }
        );
    });

    describe('OfferEnding', () => {
        it('fires only for Trial and Introductory offers ending tomorrow, to linked accepted members', async () => {
            const now = new Date('2026-03-10T08:00:00.000Z');
            const tomorrow = new Date('2026-03-11T00:00:00.000Z');
            const sharedTrial = await createSubscription({
                name: 'Shared Trial',
                status: 'Trial',
                nextBillingDate: tomorrow,
                offer: offerEndingOn(tomorrow),
                participants: sharedParticipants(),
            });
            const introductory = await createSubscription({
                name: 'Introductory Offer',
                status: 'Introductory',
                nextBillingDate: new Date('2026-04-01T00:00:00.000Z'),
                offer: offerEndingOn(new Date('2026-03-11T18:00:00.000Z'), 'introductoryPrice'),
            });
            await createSubscription({
                name: 'Canceled Trial',
                status: 'Canceled',
                canceledAt: new Date('2026-03-01T00:00:00.000Z'),
                nextBillingDate: new Date('2026-04-01T00:00:00.000Z'),
                offer: offerEndingOn(tomorrow),
            });
            await createSubscription({
                name: 'Trial Ending In Two Days',
                status: 'Trial',
                nextBillingDate: new Date('2026-03-12T00:00:00.000Z'),
                offer: offerEndingOn(new Date('2026-03-12T00:00:00.000Z')),
            });
            await createSubscription({
                name: 'Trial Ending Today',
                status: 'Trial',
                nextBillingDate: new Date('2026-03-10T20:00:00.000Z'),
                offer: offerEndingOn(new Date('2026-03-10T20:00:00.000Z')),
            });
            const active = await createSubscription({
                name: 'Active Without Offer',
                nextBillingDate: new Date('2026-04-01T00:00:00.000Z'),
            });
            await Subscription.collection.updateOne(
                { _id: active._id },
                { $set: { offer: offerEndingOn(tomorrow) } }
            );

            const first = await scheduler.processNotifications(now);
            await scheduler.processNotifications(now);

            assert.equal(first.offerEndingAlerts, 3);
            assert.deepEqual(await dedupKeysOfType('OfferEnding'), [
                `offer_end:${sharedTrial._id}:${owner._id}:2026-03-10`,
                `offer_end:${sharedTrial._id}:${accepted._id}:2026-03-10`,
                `offer_end:${introductory._id}:${owner._id}:2026-03-10`,
            ].sort());
            assert.equal(await Notification.countDocuments({ userId: pending._id }), 0);
        });
    });

    describe('WarrantyExpiring', () => {
        it('fires exactly 30 days and 1 day before expiry using UTC day boundaries', async () => {
            const now = new Date('2026-03-10T08:00:00.000Z');
            const atDayOffset = (days, time = '00:00:00.000') =>
                new Date(`${new Date(now.getTime() + days * MS_PER_DAY).toISOString().slice(0, 10)}T${time}Z`);

            const in30Days = await createProduct('Laptop 30 Days', atDayOffset(30, '23:59:59.000'));
            const in1Day = await createProduct('Phone 1 Day', atDayOffset(1));
            await createProduct('Camera 31 Days', atDayOffset(31));
            await createProduct('Tablet 29 Days', atDayOffset(29));
            await createProduct('Watch 2 Days', atDayOffset(2));
            await createProduct('Speaker Today', atDayOffset(0, '23:00:00.000'));
            await createProduct('Router Expired', atDayOffset(-1));

            const first = await scheduler.processNotifications(now);
            const rerun = await scheduler.processNotifications(new Date('2026-03-10T23:00:00.000Z'));

            assert.equal(first.warranty30dAlerts, 1);
            assert.equal(first.warranty1dAlerts, 1);
            assert.equal(rerun.warranty30dAlerts + rerun.warranty1dAlerts, 0);
            const notifications = await Notification.find({ type: 'WarrantyExpiring' }).lean();
            assert.deepEqual(notifications.map((item) => item.dedupKey).sort(), [
                `warranty_1d:${in1Day._id}:2026-03-10`,
                `warranty_30d:${in30Days._id}:2026-03-10`,
            ].sort());
            for (const notification of notifications) {
                assert.equal(notification.relatedEntityType, 'Product');
                assert.equal(String(notification.userId), String(owner._id));
            }
            assert.equal(sentEmails.length, 2);
        });
    });

    describe('partial failure isolation', () => {
        it('keeps notifying other recipients when one email or one dispatch fails', async (t) => {
            const errorLog = t.mock.method(console, 'error', () => {});
            const now = new Date('2026-03-10T08:00:00.000Z');
            const failing = await createSubscription({ name: 'Dispatch Failure Plan' });
            const healthy = await createSubscription({
                name: 'Healthy Shared Plan',
                participants: sharedParticipants(),
            });
            const product = await createProduct('Headphones', new Date('2026-03-11T00:00:00.000Z'));

            emailService.sendEmail = async (payload) => {
                if (payload.to === owner.email) {
                    throw new Error('Simulated mailbox rejection');
                }
                sentEmails.push(payload);
            };
            notificationService.dispatchNotification = async (payload) => {
                if (String(payload.relatedEntityId) === String(failing._id)) {
                    throw new Error('Simulated dispatch failure');
                }
                return originalDispatch(payload);
            };

            const summary = await scheduler.processNotifications(now);

            assert.equal(summary.billingAlerts, 2);
            assert.equal(summary.warranty1dAlerts, 1);
            assert.equal(await Notification.countDocuments({ relatedEntityId: failing._id }), 0);
            assert.equal(await Notification.countDocuments({ relatedEntityId: healthy._id }), 2);
            assert.equal(await Notification.countDocuments({ relatedEntityId: product._id }), 1);
            assert.deepEqual(sentEmails.map((email) => email.to), [accepted.email]);
            const ownerNotifications = await Notification.find({ userId: owner._id }).lean();
            assert.ok(ownerNotifications.every((notification) => notification.emailSent === false));
            assert.ok(errorLog.mock.callCount() >= 3);
        });

        it('isolates a failing warranty query from subscription notifications', async (t) => {
            t.mock.method(console, 'error', () => {});
            const sub = await createSubscription({ name: 'Independent Billing Plan' });
            productRepository.findProductsWarrantyEndingBetween = async () => {
                throw new Error('Simulated product query failure');
            };

            const result = await scheduler.runDailyJobs(new Date('2026-03-10T08:00:00.000Z'));

            assert.equal(result.notifications.billingAlerts, 1);
            assert.equal(result.notifications.warranty30dAlerts, 0);
            assert.equal(result.notifications.warranty1dAlerts, 0);
            assert.deepEqual(await dedupKeysOfType('SubscriptionBilling'), [
                `billing:${sub._id}:${owner._id}:2026-03-10`,
            ]);
        });
    });
});
