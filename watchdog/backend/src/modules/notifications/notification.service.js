
const notificationRepository = require('../../repositories/notification.repository');
const userRepository = require('../../repositories/user.repository');
const { AppError } = require('../../utils/AppError');
const emailService = require('../../services-shared/email.service');

async function listNotifications(userId) {
    return await notificationRepository.findUserNotifications(userId);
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

    const user = await userRepository.findUserById(userId);
    if (!user || !user.emailNotificationsEnabled) {
        return notification;
    }

    try {
        await emailService.sendEmail({
            to: user.email,
            subject: title,
            text: message
        });
    } catch (error) {
        console.error('Failed to send notification email:', error.message);
        return notification;
    }

    await notificationRepository.markNotificationEmailSent(
        notification._id
    );

    notification.emailSent = true;

    return notification;
}

module.exports = {
    listNotifications,
    deleteNotification,
    deleteAllNotifications,
    dispatchNotification
};
