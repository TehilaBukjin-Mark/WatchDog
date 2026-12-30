const subscriptionRepository = require('../../repositories/subscription.repository');
const productRepository = require('../../repositories/product.repository');

const notificationRepository = require('../../repositories/notification.repository');
const scheduledEvents = require('../../repositories/scheduler-notification-event.repository');
const userRepository = require('../../repositories/user.repository');
const { AppError } = require('../../utils/AppError');
const emailService = require('../../services-shared/email.service');
const { localizeNotification } = require('../../utils/notification-localization');

async function listNotifications(userId) {
    const notifications =
        await notificationRepository.findUserNotifications(userId);

    const getRelatedIds = (entityType) => [
        ...new Set(
            notifications
                .filter((notification) =>
                    notification.relatedEntityType === entityType &&
                    notification.relatedEntityId
                )
                .map((notification) => String(notification.relatedEntityId))
        )
    ];

    const subscriptionIds = getRelatedIds('Subscription');
    const productIds = getRelatedIds('Product');

    const [accessibleSubscriptions, accessibleProducts] = await Promise.all([
        subscriptionIds.length
            ? subscriptionRepository.findAccessibleSubscriptionIds(
                userId, subscriptionIds
            )
            : [],
        productIds.length
            ? productRepository.findAccessibleProductIds(
                userId, productIds
            )
            : [],
    ]);

    const accessibleIds = {
        Subscription: new Set(accessibleSubscriptions.map(String)),
        Product: new Set(accessibleProducts.map(String)),
    };

    return notifications.map((notification) => ({
        ...(typeof notification.toObject === 'function'
            ? notification.toObject()
            : notification),
        isRead: notification.isRead === true,
        canNavigate: Boolean(
            notification.relatedEntityId &&
            accessibleIds[notification.relatedEntityType]?.has(
                String(notification.relatedEntityId)
            )
        ),
    }));
}

async function markNotificationRead(notificationId, userId, isRead = true) {
    const notification =
        await notificationRepository.markNotificationRead(
            notificationId,
            userId,
            isRead
        );

    if (!notification) {
        const existing =
            await notificationRepository.findNotificationById(notificationId);

        if (existing) {
            throw new AppError(
                403,
                'FORBIDDEN',
                'You cannot update this notification'
            );
        }

        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Notification not found'
        );
    }

    return typeof notification.toObject === 'function'
        ? notification.toObject()
        : notification;
}

async function countUnreadNotifications(userId) {
    return notificationRepository.countUnreadNotifications(userId);
}

async function markAllNotificationsRead(userId) {
    return notificationRepository.markAllNotificationsRead(userId);
}

async function deleteNotification(notificationId, userId) {
    const notification =
        await notificationRepository.findNotificationById(notificationId);

    if (!notification) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Notification not found'
        );
    }
    if (notification.userId.toString() !== userId.toString()) {
        throw new AppError(
            403,
            'FORBIDDEN',
            'You cannot delete this notification'
        );
    }
    if (notification.schedulerTracked && notification.dedupKey) {
        await scheduledEvents.recordRemoval({
            key: notification.dedupKey,
            notificationId: notification._id
        });
    }

    const deleted = await notificationRepository.deleteNotificationById(
        notificationId,
        userId
    );

    if (!deleted) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Notification not found'
        );
    }
}

async function deleteAllNotifications(userId) {
    return await notificationRepository.deleteAllUserNotifications(userId);
}

async function dispatchNotification({
    userId,
    type,
    title,
    message,
    relatedEntityId,
    relatedEntityType,
    dedupKey
}) {
    const notification = await notificationRepository.createNotification({
        userId,
        type,
        title,
        message,
        relatedEntityId,
        relatedEntityType,
        dedupKey
    });

    if (!notification) {
        return null;
    }

    const status = await sendNotificationEmail({ userId, type, title, message });

    if (status === 'sent') {
        await notificationRepository.markNotificationEmailSent(notification._id);
        notification.emailSent = true;
    }

    return notification;
}

async function sendNotificationEmail({ userId, type, title, message }) {
    const user = await userRepository.findUserById(userId);
    const recipientEmail =
        typeof user?.email === 'string' ? user.email.trim() : '';
    if (!user || !user.emailNotificationsEnabled || !recipientEmail) {
        return 'skipped';
    }

    const localized = localizeNotification({ type, title, message }, user.preferredLanguage);

    try {
        await emailService.sendEmail({
            to: recipientEmail,
            subject: localized.title,
            text: localized.message
        });
    } catch (error) {
        console.error('Failed to send notification email:', error.message);
        return error.deliveryOutcome === 'not-sent'
            ? 'retryable'
            : 'uncertain';
    }

    return 'sent';
}

module.exports = {
    listNotifications,
    markNotificationRead,
    countUnreadNotifications,
    markAllNotificationsRead,
    deleteNotification,
    deleteAllNotifications,
    dispatchNotification,
    sendNotificationEmail
};
