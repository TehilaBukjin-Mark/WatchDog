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
    findSubscriptionsDueForRollover: subscriptionRepository.findSubscriptionsDueForRollover,
    findSubscriptionsBillingBetween: subscriptionRepository.findSubscriptionsBillingBetween,
    findSubscriptionsOfferEndingBetween: subscriptionRepository.findSubscriptionsOfferEndingBetween,
    updateSubscriptionById: subscriptionRepository.updateSubscriptionById,
    resetAllParticipantsPayments: subscriptionRepository.resetAllParticipantsPayments,
    findProductsWarrantyEndingBetween: productRepository.findProductsWarrantyEndingBetween,
    dispatchNotification: notificationService.dispatchNotification,
};

afterEach(() => {
    scheduler.stopScheduler();
    cron.schedule = originals.cronSchedule;
    subscriptionRepository.findExpiredOffersToTransition = originals.findExpiredOffersToTransition;
    subscriptionRepository.findSubscriptionsDueForRollover = originals.findSubscriptionsDueForRollover;
    subscriptionRepository.findSubscriptionsBillingBetween = originals.findSubscriptionsBillingBetween;
    subscriptionRepository.findSubscriptionsOfferEndingBetween = originals.findSubscriptionsOfferEndingBetween;
    subscriptionRepository.updateSubscriptionById = originals.updateSubscriptionById;
    subscriptionRepository.resetAllParticipantsPayments = originals.resetAllParticipantsPayments;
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

    it('transitions expired Trial and Introductory offers to Active and clears offer', async () => {
        const now = new Date('2026-12-15T08:00:00.000Z');
        const updates = [];

        subscriptionRepository.findExpiredOffersToTransition = async (passedNow) => {
            assert.equal(passedNow.getTime(), now.getTime());
            return [
                { _id: 'sub-trial-1', status: 'Trial', offer: { endDate: new Date('2026-12-15T00:00:00.000Z') } },
                { _id: 'sub-intro-2', status: 'Introductory', offer: { endDate: new Date('2026-12-10T00:00:00.000Z') } },
            ];
        };

        subscriptionRepository.updateSubscriptionById = async (id, data) => {
            updates.push({ id, data });
            return { _id: id, ...data };
        };

        const result = await scheduler.processExpiredOffers(now);

        assert.deepEqual(result, { matched: 2, transitioned: 2 });
        assert.deepEqual(updates, [
            { id: 'sub-trial-1', data: { status: 'Active', offer: null } },
            { id: 'sub-intro-2', data: { status: 'Active', offer: null } },
        ]);
    });

    it('rolls over nextBillingDate with end-of-month clamping and resets participant payments before updating date', async () => {
        const now = new Date('2026-01-31T10:00:00.000Z');
        const callOrder = [];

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
        ];

        subscriptionRepository.resetAllParticipantsPayments = async (subId) => {
            callOrder.push({ step: 'resetPayments', subId });
        };

        subscriptionRepository.updateSubscriptionById = async (subId, data) => {
            callOrder.push({
                step: 'updateBillingDate',
                subId,
                nextBillingDate: data.nextBillingDate.toISOString(),
            });
        };

        const result = await scheduler.processBillingRollover(now);

        assert.deepEqual(result, { matched: 2, rolledOver: 2 });
        assert.deepEqual(callOrder, [
            { step: 'resetPayments', subId: 'sub-shared-jan31' },
            {
                step: 'updateBillingDate',
                subId: 'sub-shared-jan31',
                nextBillingDate: '2026-02-28T00:00:00.000Z',
            },
            {
                step: 'updateBillingDate',
                subId: 'sub-personal',
                nextBillingDate: '2026-02-10T00:00:00.000Z',
            },
        ]);
    });

    it('recovers cleanly on retry if updateSubscriptionById fails after resetAllParticipantsPayments', async () => {
        const now = new Date('2026-12-15T06:00:00.000Z');
        let nextBillingInDb = new Date('2026-12-15T00:00:00.000Z');
        let failUpdateOnce = true;
        let resetCalls = 0;

        subscriptionRepository.findSubscriptionsDueForRollover = async (currentNow) => {
            if (nextBillingInDb.getTime() <= currentNow.getTime()) {
                return [
                    {
                        _id: 'sub-retry',
                        originalBillingDate: new Date('2026-11-15T00:00:00.000Z'),
                        nextBillingDate: nextBillingInDb,
                        frequency: 'monthly',
                        status: 'Active',
                        participants: [{ userId: 'u1', invitationStatus: 'Accepted', paymentStatus: 'Paid' }],
                    },
                ];
            }
            return [];
        };

        subscriptionRepository.resetAllParticipantsPayments = async () => {
            resetCalls += 1;
        };

        subscriptionRepository.updateSubscriptionById = async (_id, data) => {
            if (failUpdateOnce) {
                failUpdateOnce = false;
                throw new Error('Transient DB write failure');
            }
            nextBillingInDb = data.nextBillingDate;
        };

        const firstRun = await scheduler.processBillingRollover(now);
        assert.deepEqual(firstRun, { matched: 1, rolledOver: 0 });
        assert.equal(nextBillingInDb.toISOString(), '2026-12-15T00:00:00.000Z');

        const secondRun = await scheduler.processBillingRollover(now);
        assert.deepEqual(secondRun, { matched: 1, rolledOver: 1 });
        assert.equal(nextBillingInDb.toISOString(), '2027-01-15T00:00:00.000Z');

        const thirdRun = await scheduler.processBillingRollover(now);
        assert.deepEqual(thirdRun, { matched: 0, rolledOver: 0 });
        assert.equal(resetCalls, 2);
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
