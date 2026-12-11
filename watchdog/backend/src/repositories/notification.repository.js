
const Notification = require('../models/notification.model');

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

const deleteNotificationById = async (notificationId, userId) => {
    const deleted = await Notification.findOneAndDelete({
        _id: notificationId,
        userId,
    });

    return deleted !== null;
};

const deleteAllUserNotifications = async (userId) => {
    const result = await Notification.deleteMany({ userId });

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
    deleteNotificationById,
    deleteAllUserNotifications,
    markNotificationEmailSent,
};
