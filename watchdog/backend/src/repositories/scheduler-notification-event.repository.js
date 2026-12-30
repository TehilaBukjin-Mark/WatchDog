const Event = require('../models/scheduler-notification-event.model');

const RETENTION_MS = 45 * 24 * 60 * 60 * 1000;
const RETRY_DELAY_MS = 10 * 60 * 1000;
const STALE_SENDING_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 3;

async function reserve(key, now = new Date()) {
    try {
        return await Event.findOneAndUpdate(
            { _id: key },
            {
                $setOnInsert: {
                    expiresAt: new Date(now.getTime() + RETENTION_MS),
                    deliveryStatus: 'pending',
                    nextAttemptAt: now
                }
            },
            { upsert: true, returnDocument: 'after' }
        ).lean();
    } catch (error) {
        if (error.code !== 11000 || error.keyPattern?._id !== 1) {
            throw error;
        }

        const event = await Event.findById(key).lean();

        if (!event) throw error;

        return event;
    }
}

function findByKey(key) {
    return Event.findById(key).lean();
}

async function bindNotification({
    key, notificationId, status = 'pending', now = new Date()
}) {
    const result = await Event.updateOne(
        { _id: key, notificationId: null },
        {
            $set: {
                notificationId,
                deliveryStatus: status,
                nextAttemptAt: status === 'pending' ? now : null
            }
        }
    );

    return result.matchedCount === 1;
}

function findDueDeliveries(now = new Date()) {
    return Event.find({
        notificationId: { $ne: null },
        deliveryStatus: { $in: ['pending', 'retryable'] },
        attempts: { $lt: MAX_ATTEMPTS },
        nextAttemptAt: { $lte: now }
    })
        .sort({ nextAttemptAt: 1 })
        .limit(100)
        .lean();
}

function claimDelivery({ key, token, now = new Date() }) {
    return Event.findOneAndUpdate(
        {
            _id: key,
            notificationId: { $ne: null },
            deliveryStatus: { $in: ['pending', 'retryable'] },
            attempts: { $lt: MAX_ATTEMPTS },
            nextAttemptAt: { $lte: now }
        },
        {
            $set: {
                deliveryStatus: 'sending',
                deliveryToken: token,
                deliveryStartedAt: now
            },
            $inc: { attempts: 1 }
        },
        { returnDocument: 'after' }
    ).lean();
}

async function finishDelivery({
    key, token, status, attempts, now = new Date()
}) {
    if (status === 'retryable' && attempts >= MAX_ATTEMPTS) {
        status = 'exhausted';
    }

    const result = await Event.updateOne(
        {
            _id: key,
            deliveryStatus: 'sending',
            deliveryToken: token,
            attempts
        },
        {
            $set: {
                deliveryStatus: status,
                deliveryToken: null,
                nextAttemptAt: status === 'retryable'
                    ? new Date(now.getTime() + RETRY_DELAY_MS)
                    : null
            }
        },
        { runValidators: true }
    );

    return result.matchedCount === 1;
}

async function recoverStaleDeliveries(now = new Date()) {
    return Event.updateMany(
        {
            deliveryStatus: 'sending',
            deliveryStartedAt: {
                $lte: new Date(now.getTime() - STALE_SENDING_MS)
            }
        },
        {
            $set: {
                deliveryStatus: 'uncertain',
                deliveryToken: null,
                nextAttemptAt: null
            }
        }
    );
}

function findUnsyncedSentDeliveries() {
    return Event.find({
        deliveryStatus: 'sent',
        emailFlagSynced: false
    }).limit(100).lean();
}

function markEmailFlagSynced(key) {
    return Event.updateOne(
        { _id: key, deliveryStatus: 'sent' },
        { $set: { emailFlagSynced: true } }
    );
}

async function hasUnfinishedDeliveries() {
    return Boolean(await Event.exists({
        notificationId: { $ne: null },
        $or: [
            { deliveryStatus: { $in: ['pending', 'retryable', 'sending'] } },
            { deliveryStatus: 'sent', emailFlagSynced: false }
        ]
    }));
}

async function recordRemoval({ key, notificationId }) {
    await reserve(key);

    await Event.updateOne(
        { _id: key, notificationId: null },
        {
            $set: {
                notificationId,
                deliveryStatus: 'skipped',
                nextAttemptAt: null
            }
        }
    );

    await Event.updateOne(
        {
            _id: key,
            notificationId,
            deliveryStatus: { $in: ['pending', 'retryable'] }
        },
        {
            $set: {
                deliveryStatus: 'skipped',
                nextAttemptAt: null
            }
        }
    );
}

function markCreationUncertain(key) {
    return Event.updateOne(
        { _id: key, notificationId: null, deliveryStatus: 'pending' },
        {
            $set: {
                deliveryStatus: 'uncertain',
                nextAttemptAt: null
            }
        }
    );
}

function countDeliveryWarnings() {
    return Event.countDocuments({
        deliveryStatus: { $in: ['uncertain', 'exhausted', 'expired'] }
    });
}

module.exports = {
    countDeliveryWarnings,
    recordRemoval,
    markCreationUncertain,
    reserve,
    findByKey,
    bindNotification,
    findDueDeliveries,
    claimDelivery,
    finishDelivery,
    recoverStaleDeliveries,
    findUnsyncedSentDeliveries,
    markEmailFlagSynced,
    hasUnfinishedDeliveries
};
