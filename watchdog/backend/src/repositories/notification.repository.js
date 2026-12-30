
const Notification = require('../models/notification.model');
const scheduledEvents = require('./scheduler-notification-event.repository');

const DUPLICATE_KEY_ERROR_CODE = 11000;
const DEDUP_KEY_FIELD = 'dedupKey';

const createNotification = async (notificationData) => {
    try {
        return await Notification.create(notificationData);
    } catch (error) {
        if (
            error.code === DUPLICATE_KEY_ERROR_CODE &&
            error.keyPattern?.[DEDUP_KEY_FIELD] === 1
        ) {
            return null;
        }

        throw error;
    }
};

const findUserNotifications = async (userId) => {
    return Notification.find({ userId })
        .sort({ createdAt: -1 });
};

const findNotificationById = async (notificationId) => {
    return Notification.findById(notificationId);
};

const findNotificationByDedupKey = (dedupKey) =>
    Notification.findOne({ dedupKey });

const countUnreadNotifications = (userId) =>
    Notification.countDocuments({ userId, isRead: { $ne: true } });

const markNotificationRead = async (notificationId, userId, isRead = true) => {
    return Notification.findOneAndUpdate(
        {
            _id: notificationId,
            userId,
        },
        { $set: { isRead } },
        {
            new: true,
            runValidators: true,
        }
    );
};

const markAllNotificationsRead = async (userId) => {
    const result = await Notification.updateMany(
        { userId, isRead: { $ne: true } },
        { $set: { isRead: true } }
    );

    return result.modifiedCount;
};

const deleteNotificationById = async (notificationId, userId) => {
    const deleted = await Notification.findOneAndDelete({
        _id: notificationId,
        userId,
    });

    return deleted !== null;
};

const deleteAllUserNotifications = async (userId) => {
    const tracked = await Notification.find({
        userId,
        schedulerTracked: true
    });

    for (const notification of tracked) {
        if (notification.dedupKey) {
            await scheduledEvents.recordRemoval({
                key: notification.dedupKey,
                notificationId: notification._id
            });
        }
    }

    const result = await Notification.deleteMany({
        userId,
        $or: [
            { schedulerTracked: { $ne: true } },
            { _id: { $in: tracked.map(item => item._id) } }
        ]
    });

    return result.deletedCount;
};

const markNotificationEmailSent = async (notificationId) => {
    await Notification.updateOne(
        { _id: notificationId },
        { $set: { emailSent: true } }
    );
};

module.exports = {
    createNotification,
    findUserNotifications,
    findNotificationById,
    findNotificationByDedupKey,
    countUnreadNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotificationById,
    deleteAllUserNotifications,
    markNotificationEmailSent,
};
