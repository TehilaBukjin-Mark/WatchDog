const { describe, it, before, after, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const Product = require('../../../src/models/product.model');
const Notification = require('../../../src/models/notification.model');
const subscriptionRepository = require('../../../src/repositories/subscription.repository');
const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
const emailService = require('../../../src/services-shared/email.service');
const scheduler = require('../../../src/jobs/scheduler');

const mongoUri = process.env.WATCHDOG_TEST_MONGO_URI || 'mongodb://127.0.0.1:27017';
const dbName = `watchdog_test_scheduler_${randomUUID().replaceAll('-', '')}`;

const originalSendEmail = emailService.sendEmail;
const originalRolloverSubscriptionCycle = subscriptionRepository.rolloverSubscriptionCycle;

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
        subscriptionRepository.rolloverSubscriptionCycle = originalRolloverSubscriptionCycle;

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
        subscriptionRepository.rolloverSubscriptionCycle = originalRolloverSubscriptionCycle;
    });

    after(async () => {
        await mongoose.connection.dropDatabase();
        await mongoose.disconnect();
    });

    describe('Free trial persistence regression (Issue 5.4)', () => {
        const now = new Date('2026-12-27T08:00:00Z');

        const createTrial = () => Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Free Trial Regression',
            category: 'Software',
            price: 60,
            currency: 'ILS',
            frequency: 'monthly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-12-20T00:00:00Z'),
            nextBillingDate: new Date('2026-12-27T00:00:00Z'),
            status: 'Trial',
            offer: {
                type: 'freeTrial',
                startDate: new Date('2026-12-20T00:00:00Z'),
                endDate: new Date('2026-12-27T00:00:00Z'),
                price: 0,
                currency: 'ILS',
                frequency: 'monthly',
            },
        });

        it('persists the completed trial and rolls billing forward from its end date', async () => {
            const sub = await createTrial();

            await scheduler.processExpiredOffers(now);
            await scheduler.processBillingRollover(now);

            const stored = await Subscription.findById(sub._id).lean();

            assert.equal(stored.status, 'Active');
            assert.equal(stored.offer, null);
            assert.equal(stored.lastCompletedOffer.type, 'freeTrial');
            assert.equal(
                stored.lastCompletedOffer.endDate.toISOString(),
                '2026-12-27T00:00:00.000Z'
            );
            assert.equal(
                stored.nextBillingDate.toISOString(),
                '2027-01-27T00:00:00.000Z'
            );

            await scheduler.processExpiredOffers(now);
            await scheduler.processBillingRollover(now);

            const repeated = await Subscription.findById(sub._id).lean();

            assert.equal(
                repeated.nextBillingDate.toISOString(),
                '2027-01-27T00:00:00.000Z'
            );
        });

        it('preserves the trial anchor when offer and regular frequencies differ', async () => {
            const sub = await createTrial();

            await Subscription.updateOne(
                { _id: sub._id },
                {
                    $set: {
                        price: 120,
                        frequency: 'yearly',
                        'offer.frequency': 'weekly',
                        nextBillingDate: new Date('2027-01-03T00:00:00Z'),
                    },
                }
            );

            await scheduler.processExpiredOffers(now);
            await scheduler.processBillingRollover(now);

            const stored = await Subscription.findById(sub._id).lean();

            assert.equal(stored.status, 'Active');
            assert.equal(stored.offer, null);
            assert.equal(stored.frequency, 'yearly');
            assert.equal(stored.lastCompletedOffer.frequency, 'weekly');

            assert.equal(
                stored.nextBillingDate.toISOString(),
                '2027-12-27T00:00:00.000Z'
            );
        });

        it('rejects a stale user edit after the scheduler completes a trial', async (t) => {
            const sub = await createTrial();
            const originalUpdate = subscriptionRepository.updateSubscriptionById;

            t.mock.method(
                subscriptionRepository,
                'updateSubscriptionById',
                async (...args) => {
                    await scheduler.processExpiredOffers(now);
                    await scheduler.processBillingRollover(now);

                    return originalUpdate(...args);
                }
            );

            await assert.rejects(
                () => subscriptionService.updateSubscription(
                    sub._id,
                    ownerUser._id,
                    { price: 80 },
                    now
                ),
                (error) => error.code === 'CONFLICT'
            );

            const stored = await Subscription.findById(sub._id).lean();

            assert.equal(stored.price, 60);
            assert.equal(stored.status, 'Active');
            assert.equal(stored.offer, null);
            assert.equal(stored.lastCompletedOffer.type, 'freeTrial');
            assert.equal(
                stored.nextBillingDate.toISOString(),
                '2027-01-27T00:00:00.000Z'
            );
        });
    });

    it('executes full daily jobs atomically, preserves post-rollover payments, and prevents duplicates on re-run', async () => {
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
        assert.equal(allNotifications.length, 6);

        const dedupKeys = allNotifications.map((n) => n.dedupKey).sort();
        assert.deepEqual(dedupKeys, [
            `billing:${billingTomorrowSub._id}:${acceptedUser._id}:2026-01-31`,
            `billing:${billingTomorrowSub._id}:${ownerUser._id}:2026-01-31`,
            `billing:${offerEndingSub._id}:${ownerUser._id}:2026-01-31`,
            `offer_end:${offerEndingSub._id}:${ownerUser._id}:2026-01-31`,
            `warranty_1d:${warranty1dProduct._id}:2026-01-31`,
            `warranty_30d:${warranty30dProduct._id}:2026-01-31`,
        ].sort());

        assert.equal(sentEmails.length, 4);
        const adobeBilling = allNotifications.find(
            (n) => n.dedupKey === `billing:${offerEndingSub._id}:${ownerUser._id}:2026-01-31`
        );
        assert.ok(adobeBilling);
        assert.equal(adobeBilling.type, 'SubscriptionBilling');
        assert.match(adobeBilling.message, /01\/02\/2026.*USD 59\.99/);
        assert.ok(sentEmails.every((e) => e.to === ownerUser.email));

        // Participant pays after rollover -> subsequent run must preserve Paid status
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

        assert.equal(await Notification.countDocuments({}), 6);
        assert.equal(sentEmails.length, 4);

        const afterSecondRunSub = await Subscription.findById(dueSub._id).lean();
        assert.equal(afterSecondRunSub.nextBillingDate.toISOString(), '2026-02-28T00:00:00.000Z');
        const acceptedEntry = afterSecondRunSub.participants.find(
            (p) => String(p.userId) === String(acceptedUser._id)
        );
        assert.equal(acceptedEntry.paymentStatus, 'Paid');
    });

    it('atomic rollover leaves both nextBillingDate and participant payments unchanged on DB failure and recovers cleanly on retry', async () => {
        const now = new Date('2026-12-15T06:00:00.000Z');
        const originalPaidAt = new Date('2026-11-20T00:00:00.000Z');

        const sub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Atomic Retry Rollover Sub',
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
                    paidAt: originalPaidAt,
                },
            ],
        });

        let failOnce = true;
        subscriptionRepository.rolloverSubscriptionCycle = async (
            id,
            expectedDate,
            newDate,
            hasParticipants,
            expectedSubscription
        ) => {
            if (failOnce && String(id) === String(sub._id)) {
                failOnce = false;
                throw new Error('Simulated atomic DB write failure');
            }
            return originalRolloverSubscriptionCycle(
                id,
                expectedDate,
                newDate,
                hasParticipants,
                 expectedSubscription
            );
        };

        const failedReport = await scheduler.processBillingRollover(now);
        assert.deepEqual(failedReport, { matched: 1, rolledOver: 0 });

        // Atomicity check: neither date nor participant payment was mutated on failure
        const afterFailure = await Subscription.findById(sub._id).lean();
        assert.equal(afterFailure.nextBillingDate.toISOString(), '2026-12-15T00:00:00.000Z');
        assert.equal(afterFailure.participants[0].paymentStatus, 'Paid');
        assert.equal(afterFailure.participants[0].paidAt.toISOString(), originalPaidAt.toISOString());

        // Retry succeeds atomically
        const recoveryReport = await scheduler.processBillingRollover(now);
        assert.deepEqual(recoveryReport, { matched: 1, rolledOver: 1 });

        const afterRecovery = await Subscription.findById(sub._id).lean();
        assert.equal(afterRecovery.nextBillingDate.toISOString(), '2027-01-15T00:00:00.000Z');
        assert.equal(afterRecovery.participants[0].paymentStatus, 'Unpaid');
        assert.equal(afterRecovery.participants[0].paidAt, null);
    });

    it('two parallel processBillingRollover executions do not double-rollover the same subscription', async () => {
        const now = new Date('2026-12-15T06:00:00.000Z');

        const sub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Concurrent Rollover Sub',
            category: 'Cloud',
            price: 40,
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
                    paidAt: new Date('2026-11-25T00:00:00.000Z'),
                },
            ],
        });

        const [res1, res2] = await Promise.all([
            scheduler.processBillingRollover(now),
            scheduler.processBillingRollover(now),
        ]);

        assert.equal(res1.rolledOver + res2.rolledOver, 1);

        const refreshed = await Subscription.findById(sub._id).lean();
        assert.equal(refreshed.nextBillingDate.toISOString(), '2027-01-15T00:00:00.000Z');
        assert.equal(refreshed.participants[0].paymentStatus, 'Unpaid');
    });

    it('rejects rollover when billing frequency changes concurrently', async () => {
    const sub = await Subscription.create({
        ownerUserId: ownerUser._id,
        name: 'Concurrent Billing Update',
        category: 'Software',
        price: 100,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: new Date('2026-12-01T00:00:00Z'),
        nextBillingDate: new Date('2026-12-01T00:00:00Z'),
        status: 'Active',
    });

    const snapshot = await Subscription.findById(sub._id);

    await Subscription.updateOne(
        { _id: sub._id },
        { $set: { frequency: 'weekly' } }
    );

    const result = await subscriptionRepository.rolloverSubscriptionCycle(
        sub._id,
        snapshot.nextBillingDate,
        new Date('2027-01-01T00:00:00Z'),
        false,
        snapshot
    );

    assert.equal(result, null);

    const refreshed = await Subscription.findById(sub._id);

    assert.equal(refreshed.frequency, 'weekly');
    assert.equal(
        refreshed.nextBillingDate.toISOString(),
        '2026-12-01T00:00:00.000Z'
    );
});

it('rejects transition when an expired offer changes concurrently', async () => {
    const now = new Date('2026-12-15T08:00:00Z');

    const sub = await Subscription.create({
        ownerUserId: ownerUser._id,
        name: 'Concurrent Offer Update',
        category: 'Software',
        price: 240,
        currency: 'ILS',
        frequency: 'yearly',
        originalBillingDate: new Date('2026-12-01T00:00:00Z'),
        nextBillingDate: new Date('2026-12-22T00:00:00Z'),
        status: 'Introductory',
        offer: {
            type: 'introductoryPrice',
            startDate: new Date('2026-12-01T00:00:00Z'),
            endDate: new Date('2026-12-15T00:00:00Z'),
            price: 20,
            currency: 'ILS',
            frequency: 'weekly',
        },
    });

    const snapshot = await Subscription.findById(sub._id);

    await Subscription.updateOne(
        { _id: sub._id },
        {
            $set: {
                'offer.endDate': new Date('2026-12-15T06:00:00Z'),
            },
        }
    );

    const result =
        await subscriptionRepository.transitionExpiredOfferAtomically(
            sub._id,
            now,
            {},
            snapshot
        );

    assert.equal(result, null);

    const refreshed = await Subscription.findById(sub._id);

    assert.equal(refreshed.status, 'Introductory');
    assert.equal(
        refreshed.offer.endDate.toISOString(),
        '2026-12-15T06:00:00.000Z'
    );
});

    it('transitions expired Introductory offer with different frequency to regular terms and shared cost split', async () => {
        const now = new Date('2026-12-15T08:00:00.000Z');

        const sub = await Subscription.create({
            ownerUserId: ownerUser._id,
            name: 'Intro Weekly -> Regular Yearly Shared',
            category: 'Software',
            price: 240,
            currency: 'ILS',
            frequency: 'yearly',
            installmentsCount: 1,
            originalBillingDate: new Date('2026-12-01T00:00:00.000Z'),
            nextBillingDate: new Date('2026-12-22T00:00:00.000Z'),
            status: 'Introductory',
            offer: {
                type: 'introductoryPrice',
                startDate: new Date('2026-12-01T00:00:00.000Z'),
                endDate: new Date('2026-12-15T00:00:00.000Z'),
                price: 20,
                currency: 'ILS',
                frequency: 'weekly',
            },
            participants: [
                {
                    userId: ownerUser._id,
                    email: ownerUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Paid',
                    paidAt: new Date('2026-12-01T00:00:00.000Z'),
                },
                {
                    userId: acceptedUser._id,
                    email: acceptedUser.email,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Paid',
                    paidAt: new Date('2026-12-01T00:00:00.000Z'),
                },
            ],
        });

        await scheduler.processExpiredOffers(now);

        const formatted = await subscriptionService.getSubscriptionById(
            String(sub._id),
            String(ownerUser._id),
            now
        );

        assert.equal(formatted.status, 'Active');
        assert.equal(formatted.offer, null);
        assert.equal(formatted.totalActivePrice, 240);
        assert.equal(formatted.personalShare, 120);
        assert.equal(
            new Date(formatted.nextBillingDate).toISOString(),
            '2027-12-01T00:00:00.000Z'
        );
    });
});
