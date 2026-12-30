const { randomUUID } = require('node:crypto');
const events = require('../../repositories/scheduler-notification-event.repository');
const notifications = require('../../repositories/notification.repository');
const notificationService = require('./notification.service');

async function dispatchScheduledNotification(data, {
    clock = () => new Date()
} = {}) {
    const key = data.dedupKey;

    if (typeof key !== 'string' || !key.trim()) {
        throw new Error('Scheduled notification requires a dedupKey');
    }

    const now = clock();
    const event = await events.reserve(key, now);

    if (event.notificationId || event.deliveryStatus === 'uncertain') return null;

    let notification = await notifications.findNotificationByDedupKey(key);
    let created = null;

    if (!notification) {
        const current = await events.findByKey(key);

        if (current?.notificationId || current?.deliveryStatus === 'uncertain') return null;

        if (current?.createdAt &&
            now.getTime() - new Date(current.createdAt).getTime() >= 7 * 86400000) {
            await events.markCreationUncertain(key);
            return null;
        }

        created = await notifications.createNotification({
            ...data,
            schedulerTracked: true,
            createdAt: now
        });

        notification = created ||
            await notifications.findNotificationByDedupKey(key);
    }

    if (!notification) {
        const current = await events.findByKey(key);

        if (current?.notificationId || current?.deliveryStatus === 'uncertain') return null;

        throw new Error('Could not persist scheduled notification');
    }

    const status = notification.emailSent
        ? 'sent'
        : notification.schedulerTracked
            ? 'pending'
            : 'uncertain';

    await events.bindNotification({
        key,
        notificationId: notification._id,
        status,
        now
    });

    return created;
}

async function determineOutcome(event, now) {
    let notification;

    try {
        notification = await notifications.findNotificationById(
            event.notificationId
        );
    } catch {
        return 'retryable';
    }

    if (!notification) return 'skipped';
    if (notification.emailSent) return 'sent';

    const createdAt = new Date(notification.createdAt);

    if (
        !Number.isFinite(createdAt.getTime()) ||
        createdAt.toISOString().slice(0, 10) !==
            now.toISOString().slice(0, 10)
    ) {
        return 'expired';
    }

    try {
        const status = await notificationService.sendNotificationEmail(notification);

        return ['sent', 'skipped', 'retryable', 'uncertain'].includes(status)
            ? status
            : 'uncertain';
    } catch {
        return 'uncertain';
    }
}

async function processPendingEmails({
    clock = () => new Date()
} = {}) {
    let failedOperations = 0;
    let processed = 0;

    await events.recoverStaleDeliveries(clock());

    const due = await events.findDueDeliveries(clock());

    for (const event of due) {
        try {
            const token = randomUUID();

            const claimed = await events.claimDelivery({
                key: event._id,
                token,
                now: clock()
            });

            if (!claimed) continue;

            const status = await determineOutcome(claimed, clock());

            const finished = await events.finishDelivery({
                key: event._id,
                token,
                status,
                attempts: claimed.attempts,
                now: clock()
            });

            if (!finished) {
                throw new Error('Delivery ownership lost');
            }

            processed++;
        } catch {
            failedOperations++;
            console.error('[Scheduler Email] Delivery processing failed');
        }
    }

    const unsynced = await events.findUnsyncedSentDeliveries();

    for (const event of unsynced) {
        try {
            await notifications.markNotificationEmailSent(event.notificationId);
            await events.markEmailFlagSynced(event._id);
        } catch {
            failedOperations++;
            console.error('[Scheduler Email] Status synchronization failed');
        }
    }

    return {
        processed,
        failedOperations,
        pending: await events.hasUnfinishedDeliveries(),
        requiresReview: await events.countDeliveryWarnings()
    };
}

module.exports = {
    dispatchScheduledNotification,
    processPendingEmails
};
