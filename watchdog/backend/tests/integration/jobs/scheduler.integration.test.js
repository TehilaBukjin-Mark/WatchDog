const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const Product = require('../../../src/models/product.model');
const Notification = require('../../../src/models/notification.model');
const subscriptionRepository = require('../../../src/repositories/subscription.repository');
const emailService = require('../../../src/services-shared/email.service');
const scheduler = require('../../../src/jobs/scheduler');

const mongoUri = process.env.WATCHDOG_TEST_MONGO_URI || 'mongodb://127.0.0.1:27017';
const dbName = `watchdog_test_scheduler_${randomUUID().replaceAll('-', '')}`;

const originalSendEmail = emailService.sendEmail;
const originalUpdateSubscriptionById = subscriptionRepository.updateSubscriptionById;

describe('Scheduler - MongoDB Integration Tests (Issues 4.1 & 5.3)', () => {
    let ownerUser;
    let acceptedUser;
    let pendingUser;
    let sentEmails;

    before(async () => {
        await mongoose.connect(mongoUri, { dbName });
        await Promise.all([
            User.init(),
            Subscription.init(),
            Product.init(),
            Notification.init(),
        ]);
    });

    beforeEach(async () => {
        sentEmails = [];
        emailService.sendEmail = async (payload) => {
            sentEmails.push(payload);
            return { accepted: [payload.to], rejected: [] };
        };
        subscriptionRepository.updateSubscriptionById = originalUpdateSubscriptionById;

        await Promise.all([
            User.deleteMany({}),
            Subscription.deleteMany({}),
            Product.deleteMany({}),
            Notification.deleteMany({}),
        ]);

        [ownerUser, acceptedUser, pendingUser] = await User.create([
            {
                name: 'Owner User',
                email: 'owner.scheduler@example.com',
                passwordHash: '$2a$12$hashedpasswordvalue1234567890',
                emailNotificationsEnabled: true,
            },
            {
                name: 'Accepted Member',
                email: 'accepted.scheduler@example.com',
                passwordHash: '$2a$12$hashedpasswordvalue1234567890',
                emailNotificationsEnabled: false,
            },
            {
                name: 'Pending Member',
                email: 'pending.scheduler@example.com',
                passwordHash: '$2a$12$hashedpasswordvalue1234567890',
                emailNotificationsEnabled: true,
            },
        ]);
    });

    afterEach(() => {
        scheduler.stopScheduler();
        emailService.sendEmail = originalSendEmail;
        subscriptionRepository.updateSubscriptionById = originalUpdateSubscriptionById;
    });

    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    it('executes full daily jobs atomically and prevents duplicate notifications/emails/resets on re-run', async () => {
        const now = new Date('2026-01-31T08:00:00.000Z');

        const dueSub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Netflix Family',
            category: 'Streaming',
            price: 69.9,
            currency: 'ILS',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-01-31T00:00:00.000Z'),
            nextBillingDate: new Date('2026-01-31T00:00:00.000Z'),
            status: 'Active',
            offer: null,
            participants: [
                {
                    userId: ownerUser._id,
                    email: ownerUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Paid',
                    paidAt: new Date('2026-01-05T10:00:00.000Z'),
                },
                {
                    userId: acceptedUser._id,
                    email: acceptedUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Paid',
                    paidAt: new Date('2026-01-06T10:00:00.000Z'),
                },
                {
                    userId: pendingUser._id,
                    email: pendingUser.email,
                    invitationStatus: 'Pending',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                },
                {
                    userId: null,
                    email: 'unregistered.guest@example.com',
                    invitationStatus: 'Pending',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                },
            ],
        });

        const expiredTrialSub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Spotify Trial',
            category: 'Music',
            price: 29.9,
            currency: 'ILS',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-01-01T00:00:00.000Z'),
            nextBillingDate: new Date('2026-02-15T00:00:00.000Z'),
            status: 'Trial',
            offer: {
                type: 'freeTrial',
                startDate: new Date('2026-01-01T00:00:00.000Z'),
                endDate: new Date('2026-01-31T00:00:00.000Z'),
                price: 0,
                currency: 'ILS',
                frequency: 'monthly',
            },
            participants: [],
        });

        const billingTomorrowSub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'iCloud+ Shared',
            category: 'Cloud',
            price: 39.9,
            currency: 'ILS',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-01-01T00:00:00.000Z'),
            nextBillingDate: new Date('2026-02-01T12:00:00.000Z'),
            status: 'Active',
            offer: null,
            participants: [
                {
                    userId: ownerUser._id,
                    email: ownerUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                },
                {
                    userId: acceptedUser._id,
                    email: acceptedUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                },
                {
                    userId: pendingUser._id,
                    email: pendingUser.email,
                    invitationStatus: 'Pending',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                },
                {
                    userId: null,
                    email: 'notregistered@example.com',
                    invitationStatus: 'Pending',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                },
            ],
        });

        const offerEndingSub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Adobe CC',
            category: 'Software',
            price: 59.99,
            currency: 'USD',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2025-11-01T00:00:00.000Z'),
            nextBillingDate: new Date('2026-03-01T00:00:00.000Z'),
            status: 'Introductory',
            offer: {
                type: 'introductoryPrice',
                startDate: new Date('2025-11-01T00:00:00.000Z'),
                endDate: new Date('2026-02-01T00:00:00.000Z'),
                price: 29.99,
                currency: 'USD',
                frequency: 'monthly',
            },
            participants: [],
        });

        const warranty30dProduct = await Product.create({
            userId: ownerUser._id,
            name: 'MacBook Air M3',
            purchaseDate: new Date('2025-03-02T00:00:00.000Z'),
            warrantyEndDate: new Date('2026-03-02T00:00:00.000Z'),
            storeName: 'iDigital',
        });

        const warranty1dProduct = await Product.create({
            userId: acceptedUser._id,
            name: 'Dyson Airwrap',
            purchaseDate: new Date('2025-02-01T00:00:00.000Z'),
            warrantyEndDate: new Date('2026-02-01T00:00:00.000Z'),
            storeName: 'KSP',
        });

        await scheduler.runDailyJobs(now);

        const updatedTrialSub = await Subscription.findById(expiredTrialSub._id).lean();
        assert.equal(updatedTrialSub.status, 'Active');
        assert.equal(updatedTrialSub.offer, null);

        const updatedDueSub = await Subscription.findById(dueSub._id).lean();
        assert.equal(updatedDueSub.nextBillingDate.toISOString(), '2026-02-28T00:00:00.000Z');
        for (const p of updatedDueSub.participants) {
            assert.equal(p.paymentStatus, 'Unpaid');
            assert.equal(p.paidAt, null);
        }

        const allNotifications = await Notification.find({}).lean();
        assert.equal(allNotifications.length, 5);

        const dedupKeys = allNotifications.map((n) => n.dedupKey).sort();
        assert.deepEqual(dedupKeys, [
            `billing:${billingTomorrowSub._id}:${acceptedUser._id}:2026-01-31`,
            `billing:${billingTomorrowSub._id}:${ownerUser._id}:2026-01-31`,
            `offer_end:${offerEndingSub._id}:${ownerUser._id}:2026-01-31`,
            `warranty_1d:${warranty1dProduct._id}:2026-01-31`,
            `warranty_30d:${warranty30dProduct._id}:2026-01-31`,
        ].sort());

        assert.equal(sentEmails.length, 3);
        assert.ok(sentEmails.every((e) => e.to === ownerUser.email));

        const ownerNotifs = allNotifications.filter(
            (n) => String(n.userId) === String(ownerUser._id)
        );
        const acceptedUserNotifs = allNotifications.filter(
            (n) => String(n.userId) === String(acceptedUser._id)
        );
        assert.ok(ownerNotifs.every((n) => n.emailSent === true));
        assert.ok(acceptedUserNotifs.every((n) => n.emailSent === false));

        await Subscription.updateOne(
            { _id: dueSub._id, 'participants.userId': acceptedUser._id },
            {
                $set: {
                    'participants.$.paymentStatus': 'Paid',
                    'participants.$.paidAt': new Date('2026-01-31T12:00:00.000Z'),
                },
            }
        );

        await scheduler.runDailyJobs(new Date('2026-01-31T18:00:00.000Z'));

        assert.equal(await Notification.countDocuments({}), 5);
        assert.equal(sentEmails.length, 3);

        const afterSecondRunSub = await Subscription.findById(dueSub._id).lean();
        assert.equal(afterSecondRunSub.nextBillingDate.toISOString(), '2026-02-28T00:00:00.000Z');
        const acceptedEntry = afterSecondRunSub.participants.find(
            (p) => String(p.userId) === String(acceptedUser._id)
        );
        assert.equal(acceptedEntry.paymentStatus, 'Paid');
    });

    it('recovers cleanly on retry when updateSubscriptionById fails after payment reset in MongoDB', async () => {
        const now = new Date('2026-12-15T06:00:00.000Z');

        const sub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Retry Rollover Sub',
            category: 'Software',
            price: 50,
            currency: 'ILS',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-11-15T00:00:00.000Z'),
            nextBillingDate: new Date('2026-12-15T00:00:00.000Z'),
            status: 'Active',
            offer: null,
            participants: [
                {
                    userId: ownerUser._id,
                    email: ownerUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Paid',
                    paidAt: new Date('2026-11-20T00:00:00.000Z'),
                },
            ],
        });

        let failOnce = true;
        subscriptionRepository.updateSubscriptionById = async (id, data) => {
            if (failOnce && String(id) === String(sub._id)) {
                failOnce = false;
                throw new Error('Simulated DB write failure');
            }
            return originalUpdateSubscriptionById(id, data);
        };

        await scheduler.processBillingRollover(now);
        const afterFailure = await Subscription.findById(sub._id).lean();
        assert.equal(afterFailure.nextBillingDate.toISOString(), '2026-12-15T00:00:00.000Z');
        assert.equal(afterFailure.participants[0].paymentStatus, 'Unpaid');
        assert.equal(afterFailure.participants[0].paidAt, null);

        await scheduler.processBillingRollover(now);
        const afterRecovery = await Subscription.findById(sub._id).lean();
        assert.equal(afterRecovery.nextBillingDate.toISOString(), '2027-01-15T00:00:00.000Z');
        assert.equal(afterRecovery.participants[0].paymentStatus, 'Unpaid');
    });
});
