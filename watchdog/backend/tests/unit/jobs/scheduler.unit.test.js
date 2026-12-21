const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const cron = require('node-cron');

const scheduler = require('../../../src/jobs/scheduler');
const subscriptionRepository = require('../../../src/repositories/subscription.repository');
const productRepository = require('../../../src/repositories/product.repository');
const notificationService = require('../../../src/modules/notifications/notification.service');

const originals = {
    cronSchedule: cron.schedule,
    findExpiredOffersToTransition: subscriptionRepository.findExpiredOffersToTransition,
    transitionExpiredOfferAtomically: subscriptionRepository.transitionExpiredOfferAtomically,
    findSubscriptionsDueForRollover: subscriptionRepository.findSubscriptionsDueForRollover,
    rolloverSubscriptionCycle: subscriptionRepository.rolloverSubscriptionCycle,
    findSubscriptionsBillingBetween: subscriptionRepository.findSubscriptionsBillingBetween,
    findSubscriptionsOfferEndingBetween: subscriptionRepository.findSubscriptionsOfferEndingBetween,
    findProductsWarrantyEndingBetween: productRepository.findProductsWarrantyEndingBetween,
    dispatchNotification: notificationService.dispatchNotification,
};

afterEach(() => {
    scheduler.stopScheduler();
    cron.schedule = originals.cronSchedule;
    subscriptionRepository.findExpiredOffersToTransition = originals.findExpiredOffersToTransition;
    subscriptionRepository.transitionExpiredOfferAtomically = originals.transitionExpiredOfferAtomically;
    subscriptionRepository.findSubscriptionsDueForRollover = originals.findSubscriptionsDueForRollover;
    subscriptionRepository.rolloverSubscriptionCycle = originals.rolloverSubscriptionCycle;
    subscriptionRepository.findSubscriptionsBillingBetween = originals.findSubscriptionsBillingBetween;
    subscriptionRepository.findSubscriptionsOfferEndingBetween = originals.findSubscriptionsOfferEndingBetween;
    productRepository.findProductsWarrantyEndingBetween = originals.findProductsWarrantyEndingBetween;
    notificationService.dispatchNotification = originals.dispatchNotification;
});

describe('Scheduler Unit Tests (Issue 4.1)', () => {
    it('startScheduler registers a daily UTC cron task once without firing immediately', () => {
        const scheduledCalls = [];
        let stopped = false;

        cron.schedule = (expression, handler, options) => {
            scheduledCalls.push({ expression, handler, options });
            return {
                stop() {
                    stopped = true;
                },
            };
        };

        const task1 = scheduler.startScheduler();
        const task2 = scheduler.startScheduler();

        assert.equal(scheduledCalls.length, 1);
        assert.equal(scheduledCalls[0].expression, '0 0 * * *');
        assert.equal(typeof scheduledCalls[0].handler, 'function');
        assert.deepEqual(scheduledCalls[0].options, { timezone: 'UTC' });
        assert.strictEqual(task1, task2);

        scheduler.stopScheduler();
        assert.equal(stopped, true);
    });

    it('transitions expired Trial and Introductory offers atomically and recalculates nextBillingDate when offer frequency differs', async () => {
        const now = new Date('2026-12-15T08:00:00.000Z');
        const transitions = [];

        subscriptionRepository.findExpiredOffersToTransition = async (passedNow) => {
            assert.equal(passedNow.getTime(), now.getTime());
            return [
                {
                    _id: 'sub-trial-1',
                    status: 'Trial',
                    frequency: 'monthly',
                    originalBillingDate: new Date('2026-11-15T00:00:00.000Z'),
                    nextBillingDate: new Date('2026-12-15T00:00:00.000Z'),
                    offer: {
                        type: 'freeTrial',
                        endDate: new Date('2026-12-15T00:00:00.000Z'),
                        frequency: 'monthly',
                    },
                },
                {
                    _id: 'sub-intro-diff-freq',
                    status: 'Introductory',
                    frequency: 'yearly',
                    originalBillingDate: new Date('2026-12-01T00:00:00.000Z'),
                    nextBillingDate: new Date('2026-12-22T00:00:00.000Z'),
                    offer: {
                        type: 'introductoryPrice',
                        endDate: new Date('2026-12-15T00:00:00.000Z'),
                        frequency: 'weekly',
                        price: 5,
                    },
                },
            ];
        };

        subscriptionRepository.transitionExpiredOfferAtomically = async (
            id,
            passedNow,
            updateFields
        ) => {
            transitions.push({ id, passedNow, updateFields });
            return { _id: id, status: 'Active', offer: null, ...updateFields };
        };

        const result = await scheduler.processExpiredOffers(now);

        assert.deepEqual(result, { matched: 2, transitioned: 2 });
        assert.equal(transitions.length, 2);
        assert.equal(transitions[0].id, 'sub-trial-1');
        assert.deepEqual(transitions[0].updateFields, {});

        assert.equal(transitions[1].id, 'sub-intro-diff-freq');
        assert.equal(
            transitions[1].updateFields.nextBillingDate.toISOString(),
            '2027-12-01T00:00:00.000Z'
        );
    });

    it('performs atomic billing rollover with end-of-month clamping and counts only actual updates', async () => {
        const now = new Date('2026-01-31T10:00:00.000Z');
        const rolloverCalls = [];

        subscriptionRepository.findSubscriptionsDueForRollover = async () => [
            {
                _id: 'sub-shared-jan31',
                originalBillingDate: new Date('2026-01-31T00:00:00.000Z'),
                nextBillingDate: new Date('2026-01-31T00:00:00.000Z'),
                frequency: 'monthly',
                status: 'Active',
                participants: [
                    { userId: 'u1', email: 'owner@example.com', invitationStatus: 'Accepted', paymentStatus: 'Paid' },
                    { userId: 'u2', email: 'friend@example.com', invitationStatus: 'Accepted', paymentStatus: 'Paid' },
                ],
            },
            {
                _id: 'sub-personal',
                originalBillingDate: new Date('2026-01-10T00:00:00.000Z'),
                nextBillingDate: new Date('2026-01-31T00:00:00.000Z'),
                frequency: 'monthly',
                status: 'Active',
                participants: [],
            },
            {
                _id: 'sub-canceled-concurrently',
                originalBillingDate: new Date('2026-01-15T00:00:00.000Z'),
                nextBillingDate: new Date('2026-01-31T00:00:00.000Z'),
                frequency: 'monthly',
                status: 'Active',
                participants: [],
            },
        ];

        subscriptionRepository.rolloverSubscriptionCycle = async (
            subId,
            expectedNextBillingDate,
            newNextBillingDate,
            hasParticipants
        ) => {
            rolloverCalls.push({
                subId,
                expectedNextBillingDate: expectedNextBillingDate.toISOString(),
                newNextBillingDate: newNextBillingDate.toISOString(),
                hasParticipants,
            });
            if (subId === 'sub-canceled-concurrently') {
                return null;
            }
            return { _id: subId, nextBillingDate: newNextBillingDate };
        };

        const result = await scheduler.processBillingRollover(now);

        assert.deepEqual(result, { matched: 3, rolledOver: 2 });
        assert.deepEqual(rolloverCalls, [
            {
                subId: 'sub-shared-jan31',
                expectedNextBillingDate: '2026-01-31T00:00:00.000Z',
                newNextBillingDate: '2026-02-28T00:00:00.000Z',
                hasParticipants: true,
            },
            {
                subId: 'sub-personal',
                expectedNextBillingDate: '2026-01-31T00:00:00.000Z',
                newNextBillingDate: '2026-02-10T00:00:00.000Z',
                hasParticipants: false,
            },
            {
                subId: 'sub-canceled-concurrently',
                expectedNextBillingDate: '2026-01-31T00:00:00.000Z',
                newNextBillingDate: '2026-02-15T00:00:00.000Z',
                hasParticipants: false,
            },
        ]);
    });

    it('uses introductory offer frequency during billing rollover', () => {
    const subscription = {
        originalBillingDate: new Date('2026-12-01T00:00:00Z'),
        nextBillingDate: new Date('2026-12-08T00:00:00Z'),
        frequency: 'yearly',
        status: 'Introductory',
        offer: {
            type: 'introductoryPrice',
            frequency: 'weekly',
            startDate: new Date('2026-12-01T00:00:00Z'),
            endDate: new Date('2027-01-31T00:00:00Z'),
            price: 5,
        },
    };

    const result = scheduler.computeRolledOverBillingDate(
        subscription,
        new Date('2026-12-08T10:00:00Z')
    );

    assert.equal(
        result.toISOString(),
        '2026-12-15T00:00:00.000Z'
    );
});

    it('skips rollover and does not reset payments when MAX_ROLLOVER_STEPS is exceeded without passing now', async () => {
        const now = new Date('2026-12-15T00:00:00.000Z');
        let rolloverCalled = false;

        subscriptionRepository.findSubscriptionsDueForRollover = async () => [
            {
                _id: 'sub-ancient-daily',
                originalBillingDate: new Date('2020-01-01T00:00:00.000Z'),
                nextBillingDate: new Date('2020-01-01T00:00:00.000Z'),
                frequency: 'daily',
                status: 'Active',
                participants: [
                    { userId: 'u1', invitationStatus: 'Accepted', paymentStatus: 'Paid' },
                ],
            },
        ];

        subscriptionRepository.rolloverSubscriptionCycle = async () => {
            rolloverCalled = true;
            return {};
        };

        const result = await scheduler.processBillingRollover(now);

        assert.deepEqual(result, { matched: 1, rolledOver: 0 });
        assert.equal(rolloverCalled, false);
    });

    it('isolates failures across independent jobs and notification streams', async () => {
        const now = new Date('2026-12-04T09:00:00.000Z');
        const dispatched = [];

        subscriptionRepository.findExpiredOffersToTransition = async () => {
            throw new Error('Offers query DB timeout');
        };
        subscriptionRepository.findSubscriptionsDueForRollover = async () => [];
        subscriptionRepository.findSubscriptionsBillingBetween = async () => {
            throw new Error('Billing alerts query DB timeout');
        };
        subscriptionRepository.findSubscriptionsOfferEndingBetween = async () => [];
        productRepository.findProductsWarrantyEndingBetween = async (start) => {
            if (start.toISOString() === '2026-12-05T00:00:00.000Z') {
                return [
                    {
                        _id: '674f3001',
                        userId: '674f1002',
                        name: 'Coffee Machine',
                        warrantyEndDate: new Date('2026-12-05T00:00:00.000Z'),
                    },
                ];
            }
            return [];
        };

        notificationService.dispatchNotification = async (payload) => {
            dispatched.push(payload);
            return payload;
        };

        const report = await scheduler.runDailyJobs(now);

        assert.equal(report.offers.error, 'Offers query DB timeout');
        assert.equal(report.rollover.rolledOver, 0);
        assert.equal(report.notifications.billingAlerts, 0);
        assert.equal(report.notifications.warranty1dAlerts, 1);
        assert.equal(dispatched.length, 1);
        assert.equal(dispatched[0].dedupKey, 'warranty_1d:674f3001:2026-12-04');
    });

    it('guards against overlapping runDailyJobs invocations within the same process', async () => {
        const now = new Date('2026-12-15T00:00:00.000Z');
        let offersCalls = 0;

        subscriptionRepository.findExpiredOffersToTransition = async () => {
            offersCalls += 1;
            await new Promise((resolve) => setTimeout(resolve, 25));
            return [];
        };
        subscriptionRepository.findSubscriptionsDueForRollover = async () => [];
        subscriptionRepository.findSubscriptionsBillingBetween = async () => [];
        subscriptionRepository.findSubscriptionsOfferEndingBetween = async () => [];
        productRepository.findProductsWarrantyEndingBetween = async () => [];

        const [res1, res2] = await Promise.all([
            scheduler.runDailyJobs(now),
            scheduler.runDailyJobs(now),
        ]);

        assert.equal(offersCalls, 1);
        assert.deepEqual(res1, res2);
    });

    it('dispatches billing, offer-ending, and 30d/1d warranty notifications only to registered & linked recipients with exact dedupKeys', async () => {
        const now = new Date('2026-12-04T09:00:00.000Z');
        const dispatched = [];

        subscriptionRepository.findSubscriptionsBillingBetween = async (start, end) => {
            assert.equal(start.toISOString(), '2026-12-05T00:00:00.000Z');
            assert.equal(end.toISOString(), '2026-12-05T23:59:59.999Z');
            return [
                {
                    _id: '674f2001',
                    ownerUserId: '674f1001',
                    name: 'Netflix',
                    price: 69.9,
                    currency: 'ILS',
                    frequency: 'monthly',
                    status: 'Active',
                    nextBillingDate: new Date('2026-12-05T00:00:00.000Z'),
                    participants: [
                        { userId: '674f1001', email: 'owner@test.com', invitationStatus: 'Accepted' },
                        { userId: '674f1002', email: 'linked@test.com', invitationStatus: 'Accepted' },
                        { userId: '674f1003', email: 'pending@test.com', invitationStatus: 'Pending' },
                        { userId: null, email: 'unregistered@test.com', invitationStatus: 'Pending' },
                    ],
                },
            ];
        };

        subscriptionRepository.findSubscriptionsOfferEndingBetween = async (start, end) => {
            assert.equal(start.toISOString(), '2026-12-05T00:00:00.000Z');
            assert.equal(end.toISOString(), '2026-12-05T23:59:59.999Z');
            return [
                {
                    _id: '674f2002',
                    ownerUserId: '674f1001',
                    name: 'Apple TV+',
                    price: 34.9,
                    currency: 'ILS',
                    frequency: 'monthly',
                    status: 'Trial',
                    offer: { type: 'freeTrial', endDate: new Date('2026-12-05T00:00:00.000Z') },
                    participants: [
                        { userId: null, email: 'unlinked@test.com', invitationStatus: 'Pending' },
                    ],
                },
            ];
        };

        productRepository.findProductsWarrantyEndingBetween = async (start, end) => {
            if (start.toISOString() === '2027-01-03T00:00:00.000Z') {
                assert.equal(end.toISOString(), '2027-01-03T23:59:59.999Z');
                return [
                    {
                        _id: '674f3030',
                        userId: '674f1001',
                        name: 'MacBook Pro',
                        warrantyEndDate: new Date('2027-01-03T00:00:00.000Z'),
                    },
                ];
            }
            if (start.toISOString() === '2026-12-05T00:00:00.000Z') {
                assert.equal(end.toISOString(), '2026-12-05T23:59:59.999Z');
                return [
                    {
                        _id: '674f3001',
                        userId: '674f1002',
                        name: 'Coffee Machine',
                        warrantyEndDate: new Date('2026-12-05T00:00:00.000Z'),
                    },
                ];
            }
            return [];
        };

        notificationService.dispatchNotification = async (payload) => {
            dispatched.push(payload);
            return payload;
        };

        const summary = await scheduler.processNotifications(now);

        assert.deepEqual(summary, {
            billingAlerts: 2,
            offerEndingAlerts: 1,
            warranty30dAlerts: 1,
            warranty1dAlerts: 1,
        });

        const actualNormalized = dispatched
            .map((n) => ({
                userId: n.userId,
                type: n.type,
                relatedEntityType: n.relatedEntityType,
                relatedEntityId: n.relatedEntityId,
                dedupKey: n.dedupKey,
            }))
            .sort((a, b) => a.dedupKey.localeCompare(b.dedupKey));

        const expectedNormalized = [
            {
                userId: '674f1001',
                type: 'SubscriptionBilling',
                relatedEntityType: 'Subscription',
                relatedEntityId: '674f2001',
                dedupKey: 'billing:674f2001:674f1001:2026-12-04',
            },
            {
                userId: '674f1002',
                type: 'SubscriptionBilling',
                relatedEntityType: 'Subscription',
                relatedEntityId: '674f2001',
                dedupKey: 'billing:674f2001:674f1002:2026-12-04',
            },
            {
                userId: '674f1001',
                type: 'OfferEnding',
                relatedEntityType: 'Subscription',
                relatedEntityId: '674f2002',
                dedupKey: 'offer_end:674f2002:674f1001:2026-12-04',
            },
            {
                userId: '674f1001',
                type: 'WarrantyExpiring',
                relatedEntityType: 'Product',
                relatedEntityId: '674f3030',
                dedupKey: 'warranty_30d:674f3030:2026-12-04',
            },
            {
                userId: '674f1002',
                type: 'WarrantyExpiring',
                relatedEntityType: 'Product',
                relatedEntityId: '674f3001',
                dedupKey: 'warranty_1d:674f3001:2026-12-04',
            },
        ].sort((a, b) => a.dedupKey.localeCompare(b.dedupKey));

        assert.deepEqual(actualNormalized, expectedNormalized);
    });
});

describe('Free trial billing regression (Issue 5.4)', () => {
    it('anchors recurring payments to the completed free trial end date', () => {
        const subscription = {
            status: 'Active',
            frequency: 'monthly',
            originalBillingDate: new Date('2026-12-20T00:00:00Z'),
            nextBillingDate: new Date('2026-12-27T00:00:00Z'),
            offer: null,
            lastCompletedOffer: {
                type: 'freeTrial',
                startDate: new Date('2026-12-20T00:00:00Z'),
                endDate: new Date('2026-12-27T00:00:00Z'),
                price: 0,
                currency: 'ILS',
                frequency: 'monthly',
            },
        };

        const result = scheduler.computeRolledOverBillingDate(
            subscription,
            new Date('2026-12-27T10:00:00Z')
        );

        assert.equal(
            result.toISOString(),
            '2027-01-27T00:00:00.000Z'
        );
    });
});
