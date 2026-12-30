const cron = require('node-cron');
const subscriptionRepository = require('../repositories/subscription.repository');
const productRepository = require('../repositories/product.repository');
const {
    calculateNextBillingDate,
    computeInitialNextBillingDate,
    getRegularBillingAnchor,
    getActiveBillingTerms,
    getSubscriptionChargeOnDate,
    usesDerivedChargeSchedule,
    getScheduledChargeAmounts,
} = require('../modules/subscriptions/subscription.service');
const notificationService = require('../modules/notifications/notification.service');

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_DAILY_CRON_EXPRESSION = '0 0 * * *';
const MAX_ROLLOVER_STEPS = 1000;

let scheduledTask = null;
let activeDailyJobPromise = null;

const extractIdString = (value) => {
    if (!value) {
        return null;
    }
    if (typeof value === 'object' && value._id) {
        return String(value._id);
    }
    return String(value);
};

const formatUtcDateKey = (date) => {
    const year = date.getUTCFullYear();
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getUtcDayRange = (referenceDate, daysOffset = 0) => {
    const target = new Date(referenceDate.getTime() + daysOffset * MS_PER_DAY);
    const year = target.getUTCFullYear();
    const month = target.getUTCMonth();
    const day = target.getUTCDate();

    return {
        startDate: new Date(Date.UTC(year, month, day, 0, 0, 0, 0)),
        endDate: new Date(Date.UTC(year, month, day, 23, 59, 59, 999)),
    };
};

const getEligibleSubscriptionRecipients = (subscription) => {
    const recipientIds = new Set();

    const ownerId = extractIdString(subscription.ownerUserId);
    if (ownerId) {
        recipientIds.add(ownerId);
    }

    const participants = Array.isArray(subscription.participants)
        ? subscription.participants
        : [];

    for (const participant of participants) {
        const participantUserId = extractIdString(participant?.userId);
        if (
            participantUserId &&
            participant.invitationStatus === 'Accepted'
        ) {
            recipientIds.add(participantUserId);
        }
    }

    return Array.from(recipientIds);
};

/**
 * Advances billing date cycle-by-cycle until strictly after `now`.
 * Returns null if MAX_ROLLOVER_STEPS is exceeded without reaching a date > now.
 */
const computeRolledOverBillingDate = (
    subscription,
    now,
    maxSteps = MAX_ROLLOVER_STEPS
) => {
    let nextDate = new Date(subscription.nextBillingDate);
    let steps = 0;

    while (
        nextDate.getTime() <= now.getTime() &&
        steps < maxSteps
    ) {
        const activeTerms = getActiveBillingTerms(
            subscription,
            nextDate
        );

        const regularAnchor = getRegularBillingAnchor(subscription);

        const billingAnchor =
            nextDate >= new Date(regularAnchor)
                ? regularAnchor
                : subscription.originalBillingDate;

        nextDate = calculateNextBillingDate(
            billingAnchor,
            activeTerms.frequency,
            nextDate
        );

        steps += 1;
    }

    if (
        !Number.isFinite(nextDate.getTime()) ||
        nextDate.getTime() <= now.getTime()
    ) {
        return null;
    }

    return nextDate;
};

/**
 * 1. Transitions Trial / Introductory subscriptions whose offer.endDate <= now to Active.
 * Recalculates nextBillingDate using regular subscription frequency if offer frequency differed.
 */
async function processExpiredOffers(now = new Date(), onFailure = () => {}, assertActive = () => {}) {
    assertActive();
    const expiredOffers =
        await subscriptionRepository.findExpiredOffersToTransition(now);

    let transitionedCount = 0;

    for (const subscription of expiredOffers) {
        assertActive();
        const subId = extractIdString(subscription._id);
        try {
            const updateFields = {};
            const offerFrequency = subscription.offer?.frequency;
            const regularFrequency = subscription.frequency;

            if (
                offerFrequency &&
                regularFrequency &&
                offerFrequency !== regularFrequency &&
                subscription.nextBillingDate &&
                new Date(subscription.nextBillingDate).getTime() > now.getTime() &&
                subscription.originalBillingDate
            ) {
                updateFields.nextBillingDate = computeInitialNextBillingDate(
                    getRegularBillingAnchor(subscription),
                    regularFrequency,
                    now
                );
            }

            const updated =
                await subscriptionRepository.transitionExpiredOfferAtomically(
                    subId,
                    now,
                    updateFields,
                    subscription
                );

            if (updated) {
                transitionedCount += 1;
            }
        } catch (error) {
            assertActive();
            onFailure();
            console.error(
                `[Scheduler] Failed to transition expired offer for subscription ${subId}:`,
                error.message
            );
        }
    }

    return {
        matched: expiredOffers.length,
        transitioned: transitionedCount,
    };
}

/**
 * 2. Atomically advances nextBillingDate for due subscriptions and resets shared participant payments
 * in a single guarded DB operation.
 */
async function processBillingRollover(now = new Date(), onFailure = () => {}, assertActive = () => {}) {
    assertActive();
    const dueSubscriptions =
        await subscriptionRepository.findSubscriptionsDueForRollover(now);

    let rolledOverCount = 0;

    for (const subscription of dueSubscriptions) {
        assertActive();
        const subId = extractIdString(subscription._id);
        try {
            const nextBillingDate = computeRolledOverBillingDate(
                subscription,
                now
            );

            if (!nextBillingDate) {
                assertActive();
                onFailure();
                console.error(
                    `[Scheduler] Max rollover steps (${MAX_ROLLOVER_STEPS}) exceeded for subscription ${subId}; skipping rollover.`
                );
                continue;
            }

            const hasParticipants =
                Array.isArray(subscription.participants) &&
                subscription.participants.length > 0;

            const updated =
                await subscriptionRepository.rolloverSubscriptionCycle(
                    subId,
                    subscription.nextBillingDate,
                    nextBillingDate,
                    hasParticipants,
                    subscription
                );

            if (updated) {
                rolledOverCount += 1;
            }
        } catch (error) {
            assertActive();
            onFailure();
            console.error(
                `[Scheduler] Failed billing rollover for subscription ${subId}:`,
                error.message
            );
        }
    }

    return {
        matched: dueSubscriptions.length,
        rolledOver: rolledOverCount,
    };
}

const formatAmount = (currency, amount) =>
    `${currency} ${Number(amount).toFixed(2)}`;

const buildBillingAlertContent = (subscription, userId, billingDate, terms, today = false) => {
    const billingPhrase = today
        ? 'is scheduled to be billed today'
        : 'will be billed tomorrow';
    const billingDateLabel = formatUtcDateKey(billingDate)
        .split('-')
        .reverse()
        .join('/');
    const ownerId = extractIdString(subscription.ownerUserId);
    const { isShared, amount, totalAmount } = getScheduledChargeAmounts(
        subscription, terms, userId
    );

    if (!isShared) {
        return {
            title: 'Upcoming subscription billing',
            message: `${subscription.name} ${billingPhrase} (${billingDateLabel}): ${formatAmount(terms.currency, totalAmount)}`,
        };
    }

    const total = formatAmount(terms.currency, totalAmount);
    const share = formatAmount(terms.currency, amount);

    if (userId === ownerId) {
        return {
            title: 'Upcoming subscription billing',
            message: `${subscription.name} ${billingPhrase} (${billingDateLabel}): total ${total}, your share ${share}.`,
        };
    }

    return {
        title: 'Shared subscription payment reminder',
        message: `${subscription.name} ${billingPhrase} (${billingDateLabel}). Please transfer your share of ${share} to the subscription owner.`,
    };
};

async function dispatchSubscriptionBillingAlerts(now, dateKey, onFailure, assertActive, dispatch, offset = 1) {
    const { startDate, endDate } = getUtcDayRange(now, offset);
    const subscriptions =
        await subscriptionRepository.findSubscriptionsBillingBetween(
            startDate,
            endDate,
            offset === 0
                ? { includeDerivedSchedules: true, includeAllSchedules: true }
                : { includeDerivedSchedules: true }
        );

    let sentCount = 0;

    for (const subscription of subscriptions) {
        assertActive();
        const subId = extractIdString(subscription._id);
        // Ordinary plans still use the persisted renewal date. For derived
        // schedules, check tomorrow itself, including months with no payment.
        if (!['Active', 'Introductory'].includes(subscription.status)) continue;
        const billingDate = offset === 0 || usesDerivedChargeSchedule(subscription)
            ? startDate
            : new Date(subscription.nextBillingDate);

        if (!Number.isFinite(billingDate.getTime()) ||
            billingDate < startDate || billingDate > endDate) continue;

        let terms;
        try {
            terms = getSubscriptionChargeOnDate(subscription, billingDate);
        } catch (error) {
            assertActive();
            onFailure();
            console.error(
                `[Scheduler] Failed to calculate charge for sub ${subId}:`,
                error.message
            );
            continue;
        }
        if (!terms) continue;

        const recipients = getEligibleSubscriptionRecipients(subscription);
        for (const userId of recipients) {
            assertActive();
            try {
                const { title, message } = buildBillingAlertContent(
                    subscription,
                    userId,
                    billingDate,
                    terms,
                    offset === 0
                );
                const created = await dispatch({
                    userId,
                    type: 'SubscriptionBilling',
                    title,
                    message,
                    relatedEntityId: subId,
                    relatedEntityType: 'Subscription',
                    dedupKey: `billing:${subId}:${userId}:${dateKey}`,
                });

                if (created) {
                    sentCount += 1;
                }
            } catch (error) {
                assertActive();
                onFailure();
                console.error(
                    `[Scheduler] Failed billing notification for sub ${subId}, user ${userId}:`,
                    error.message
                );
            }
        }
    }

    return sentCount;
}

async function dispatchOfferEndingAlerts(now, dateKey, onFailure, assertActive, dispatch) {
    const { startDate, endDate } = getUtcDayRange(now, 1);
    const subscriptions =
        await subscriptionRepository.findSubscriptionsOfferEndingBetween(
            startDate,
            endDate
        );

    let sentCount = 0;

    for (const subscription of subscriptions) {
        assertActive();
        const subId = extractIdString(subscription._id);
        const recipients = getEligibleSubscriptionRecipients(subscription);
        const offerEndLabel = subscription.offer?.endDate
            ? formatUtcDateKey(new Date(subscription.offer.endDate))
            : formatUtcDateKey(startDate);

        for (const userId of recipients) {
            assertActive();
            try {
                const created = await dispatch({
                    userId,
                    type: 'OfferEnding',
                    title: `Offer ends tomorrow: ${subscription.name}`,
                    message: `The offer for ${subscription.name} ends tomorrow (${offerEndLabel}). The subscription will then be billed at the regular rate (${subscription.currency} ${subscription.price}).`,
                    relatedEntityId: subId,
                    relatedEntityType: 'Subscription',
                    dedupKey: `offer_end:${subId}:${userId}:${dateKey}`,
                });

                if (created) {
                    sentCount += 1;
                }
            } catch (error) {
                assertActive();
                onFailure();
                console.error(
                    `[Scheduler] Failed offer-ending notification for sub ${subId}, user ${userId}:`,
                    error.message
                );
            }
        }
    }

    return sentCount;
}

async function dispatchWarrantyAlertsForOffset(now, dateKey, daysOffset, onFailure, assertActive, dispatch, startOffset = daysOffset) {
    const { startDate } = getUtcDayRange(now, startOffset);
    const { endDate } = getUtcDayRange(now, daysOffset);
    const products =
        await productRepository.findProductsWarrantyEndingBetween(
            startDate,
            endDate
        );

    const keyPrefix = daysOffset === 30 ? 'warranty_30d' : 'warranty_1d';
    let sentCount = 0;

    for (const product of products) {
        assertActive();
        const productId = extractIdString(product._id);
        const userId = extractIdString(product.userId);
        if (!productId || !userId) {
            continue;
        }

        const expiry = getUtcDayRange(new Date(product.warrantyEndDate)).startDate;
        const today = getUtcDayRange(now).startDate;

        const remaining = (expiry.getTime() - today.getTime()) / MS_PER_DAY;

        if (!Number.isFinite(remaining) ||
            remaining < startOffset || remaining > daysOffset) {
            continue;
        }

        const expiryLabel = formatUtcDateKey(expiry);
        const originalReminderDay = new Date(
            expiry.getTime() - daysOffset * MS_PER_DAY
        );

        const reminderKey = formatUtcDateKey(originalReminderDay);

        const when = remaining === 0
            ? 'today'
            : remaining === 1
                ? 'tomorrow'
                : 'in ' + remaining + ' days';

        try {
            const created = await dispatch({
                userId,
                type: 'WarrantyExpiring',
                title: `Warranty expires ${when}: ${product.name}`,
                message: `The warranty for ${product.name} expires ${when} (${expiryLabel}).`,
                relatedEntityId: productId,
                relatedEntityType: 'Product',
                dedupKey: `${keyPrefix}:${productId}:${reminderKey}`,
            });

            if (created) {
                sentCount += 1;
            }
        } catch (error) {
            assertActive();
            onFailure();
            console.error(
                `[Scheduler] Failed ${keyPrefix} notification for product ${productId}:`,
                error.message
            );
        }
    }

    return sentCount;
}

/**
 * 3. Dispatches deduplicated internal + email alerts with full failure isolation
 * across independent notification streams.
 */
async function processNotifications(now = new Date(), onFailure = () => {}, assertActive = () => {}, dispatch = notificationService.dispatchNotification, missedDays = 0) {
    assertActive();
    const dateKey = formatUtcDateKey(now);

    const results = await Promise.allSettled([
        dispatchSubscriptionBillingAlerts(now, dateKey, onFailure, assertActive, dispatch),
        dispatchOfferEndingAlerts(now, dateKey, onFailure, assertActive, dispatch),
        dispatchWarrantyAlertsForOffset(now, dateKey, 30, onFailure, assertActive, dispatch, Math.max(2, 30 - missedDays)),
        dispatchWarrantyAlertsForOffset(now, dateKey, 1, onFailure, assertActive, dispatch, Math.max(0, 1 - missedDays)),
    ]);

    const taskNames = [
        'billingAlerts',
        'offerEndingAlerts',
        'warranty30dAlerts',
        'warranty1dAlerts',
    ];

    const summary = {
        billingAlerts: 0,
        offerEndingAlerts: 0,
        warranty30dAlerts: 0,
        warranty1dAlerts: 0,
    };

    results.forEach((result, idx) => {
        if (result.status === 'fulfilled') {
            summary[taskNames[idx]] = result.value;
        } else {
            assertActive();
            onFailure();
            console.error(
                `[Scheduler] Notification sub-task ${taskNames[idx]} failed:`,
                result.reason?.message || result.reason
            );
        }
    });

    return summary;
}

async function executeDailyJobsInternal(referenceDate, assertActive, dispatch, catchUpFromDay) {
    let failedOperations = 0;
    const onFailure = () => { failedOperations += 1; };

    const today = getUtcDayRange(referenceDate).startDate;
    const firstDay = catchUpFromDay
        ? new Date(catchUpFromDay + 'T00:00:00Z')
        : today;

    if (!Number.isFinite(firstDay.getTime())) {
        throw new Error('Invalid catch-up date');
    }

    const missedDays = Math.max(0, Math.min(30,
        (today.getTime() - firstDay.getTime()) / MS_PER_DAY
    ));

    let recoveredBillingAlerts = 0;

    if (missedDays > 0) {
        try {
            assertActive();

            const yesterdayKey = formatUtcDateKey(
                getUtcDayRange(referenceDate, -1).startDate
            );

            recoveredBillingAlerts = await dispatchSubscriptionBillingAlerts(
                referenceDate, yesterdayKey, onFailure, assertActive, dispatch, 0
            );
        } catch {
            assertActive();
            onFailure();
            console.error('[Scheduler] Billing catch-up failed');
        }
    }

    let offersResult = { matched: 0, transitioned: 0, error: null };
    let rolloverResult = { matched: 0, rolledOver: 0, error: null };
    let notificationsResult = {
        billingAlerts: 0,
        offerEndingAlerts: 0,
        warranty30dAlerts: 0,
        warranty1dAlerts: 0,
        error: null,
    };

    try {
        offersResult = await processExpiredOffers(referenceDate, onFailure, assertActive);
    } catch (error) {
        assertActive();
        onFailure();
        console.error('[Scheduler] processExpiredOffers failed:', error.message);
        offersResult = { matched: 0, transitioned: 0, error: error.message };
    }

    try {
        rolloverResult = await processBillingRollover(referenceDate, onFailure, assertActive);
    } catch (error) {
        assertActive();
        onFailure();
        console.error('[Scheduler] processBillingRollover failed:', error.message);
        rolloverResult = { matched: 0, rolledOver: 0, error: error.message };
    }

    try {
        notificationsResult = await processNotifications(referenceDate, onFailure, assertActive, dispatch, missedDays);
    } catch (error) {
        assertActive();
        onFailure();
        console.error('[Scheduler] processNotifications failed:', error.message);
        notificationsResult = {
            billingAlerts: 0,
            offerEndingAlerts: 0,
            warranty30dAlerts: 0,
            warranty1dAlerts: 0,
            error: error.message,
        };
    }

    assertActive();
    notificationsResult.billingAlerts += recoveredBillingAlerts;

    return {
        executedAt: referenceDate.toISOString(),
        failedOperations,
        offers: offersResult,
        rollover: rolloverResult,
        notifications: notificationsResult,
    };
}

/**
 * Executes all daily background jobs sequentially in consistency-safe order,
 * preventing overlapping executions within the same process.
 */
async function runDailyJobs(now = new Date(), { assertActive = () => {}, dispatch = notificationService.dispatchNotification, catchUpFromDay = null } = {}) {
    if (activeDailyJobPromise) {
        return activeDailyJobPromise;
    }

    const referenceDate =
        now instanceof Date ? new Date(now.getTime()) : new Date(now);

    activeDailyJobPromise = executeDailyJobsInternal(referenceDate, assertActive, dispatch, catchUpFromDay).finally(
        () => {
            activeDailyJobPromise = null;
        }
    );

    return activeDailyJobPromise;
}

/**
 * Starts the daily node-cron scheduler (idempotent).
 */
function startScheduler(cronExpression = DEFAULT_DAILY_CRON_EXPRESSION) {
    if (scheduledTask) {
        return scheduledTask;
    }

    scheduledTask = cron.schedule(
        cronExpression,
        async () => {
            try {
                await runDailyJobs(new Date());
            } catch (error) {
                console.error('[Scheduler] Unhandled daily job failure:', error);
            }
        },
        {
            timezone: 'UTC',
        }
    );

    return scheduledTask;
}

function stopScheduler() {
    if (scheduledTask) {
        scheduledTask.stop();
        scheduledTask = null;
    }
}

module.exports = {
    startScheduler,
    stopScheduler,
    runDailyJobs,
    processExpiredOffers,
    processBillingRollover,
    processNotifications,
    computeRolledOverBillingDate,
};
