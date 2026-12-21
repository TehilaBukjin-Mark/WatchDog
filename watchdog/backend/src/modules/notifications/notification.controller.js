const { asyncHandler } = require('../../utils/asyncHandler');
const notificationService = require('./notification.service');

const listNotifications = asyncHandler(async (req, res) => {
    const notifications = await notificationService.listNotifications(
        req.user._id
    );

    const formattedNotifications = notifications.map((notification) => ({
        _id: notification._id,
        type: notification.type,
        title: notification.title,
        message: notification.message,
        relatedEntityId: notification.relatedEntityId,
        relatedEntityType: notification.relatedEntityType,
        canNavigate: notification.canNavigate,
        emailSent: notification.emailSent,
        createdAt: notification.createdAt
    }));

    return res.status(200).json({
        success: true,
        data: {
            notifications: formattedNotifications
        },
        meta: {
            totalCount: formattedNotifications.length
        }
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
    deleteNotification,
    deleteAllNotifications
};
