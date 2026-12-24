const { requestLanguage, translateMessage } = require('../../utils/localization');
const { asyncHandler } = require('../../utils/asyncHandler');
const notificationService = require('./notification.service');
const { localizeNotification } = require('../../utils/notification-localization');

const formatNotification = (notification, language) => ({
    _id: notification._id,
    type: notification.type,
    ...localizeNotification(notification, language),
    relatedEntityId: notification.relatedEntityId,
    relatedEntityType: notification.relatedEntityType,
    canNavigate: notification.canNavigate,
    emailSent: notification.emailSent,
    isRead: notification.isRead === true,
    createdAt: notification.createdAt
});

const listNotifications = asyncHandler(async (req, res) => {
    const notifications = await notificationService.listNotifications(
        req.user._id
    );

    const language = requestLanguage(req);
    const formattedNotifications = notifications.map((notification) =>
        formatNotification(notification, language)
    );
    const unreadCount = formattedNotifications.reduce(
        (count, notification) =>
            notification.isRead ? count : count + 1,
        0
    );

    return res.status(200).json({
        success: true,
        data: {
            notifications: formattedNotifications
        },
        meta: {
            totalCount: formattedNotifications.length,
            unreadCount
        }
    });
});

const markNotificationRead = asyncHandler(async (req, res) => {
    const { isRead = true } = req.body ?? {};
    const userId = req.user._id;
    const notification = await notificationService.markNotificationRead(
        req.params.id,
        userId,
        isRead
    );
    const unreadCount = await notificationService.countUnreadNotifications(userId);

    return res.status(200).json({
        success: true,
        message: translateMessage(
            isRead ? 'Notification marked as read' : 'Notification marked as unread',
            requestLanguage(req)
        ),
        data: {
            notification: formatNotification(notification, requestLanguage(req))
        },
        meta: { unreadCount }
    });
});

const markAllNotificationsRead = asyncHandler(async (req, res) => {
    const modifiedCount = await notificationService.markAllNotificationsRead(
        req.user._id
    );

    return res.status(200).json({
        success: true,
        message: translateMessage('All notifications marked as read', requestLanguage(req)),
        data: { modifiedCount },
        meta: { unreadCount: 0 }
    });
});

const deleteNotification = asyncHandler(async (req, res) => {
    const notificationId = req.params.id;
    const userId = req.user._id;

    await notificationService.deleteNotification(
        notificationId,
        userId
    );

    return res.status(200).json({
        success: true,
        message: translateMessage('Notification deleted', requestLanguage(req))
    });
});

const deleteAllNotifications = asyncHandler(async (req, res) => {
    const userId = req.user._id;

    const deletedCount = await notificationService.deleteAllNotifications(
        userId
    );

    return res.status(200).json({
        success: true,
        message: translateMessage('All notifications deleted', requestLanguage(req)),
        data: {
            deletedCount
        }
    });
});

module.exports = {
    listNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    deleteAllNotifications
};
