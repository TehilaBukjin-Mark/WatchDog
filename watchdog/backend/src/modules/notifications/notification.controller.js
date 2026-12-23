const { requestLanguage, translateMessage } = require('../../utils/localization');
const { asyncHandler } = require('../../utils/asyncHandler');
const notificationService = require('./notification.service');
const { localizeNotification } = require('../../utils/notification-localization');

const listNotifications = asyncHandler(async (req, res) => {
    const notifications = await notificationService.listNotifications(
        req.user._id
    );

    const formattedNotifications = notifications.map((notification) => ({
        _id: notification._id,
        type: notification.type,
        ...localizeNotification(notification, requestLanguage(req)),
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
    deleteNotification,
    deleteAllNotifications
};
