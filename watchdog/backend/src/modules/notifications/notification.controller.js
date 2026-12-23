const { asyncHandler } = require('../../utils/asyncHandler');
const notificationService = require('./notification.service');

const formatNotification = (notification) => ({
    _id: notification._id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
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

    const formattedNotifications =
        notifications.map(formatNotification);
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
        message: isRead ? 'Notification marked as read' : 'Notification marked as unread',
        data: {
            notification: formatNotification(notification)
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
        message: 'All notifications marked as read',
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
        message: 'Notification deleted'
    });
});

const deleteAllNotifications = asyncHandler(async (req, res) => {
    const userId = req.user._id;

    const deletedCount = await notificationService.deleteAllNotifications(
        userId
    );

    return res.status(200).json({
        success: true,
        message: 'All notifications deleted',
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
