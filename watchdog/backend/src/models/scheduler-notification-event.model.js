const mongoose = require('mongoose');

const schema = new mongoose.Schema({
    _id: { type: String, required: true },
    notificationId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null
    },
    deliveryStatus: {
        type: String,
        enum: [
            'pending', 'sending', 'retryable', 'sent',
            'skipped', 'uncertain', 'exhausted', 'expired'
        ],
        default: 'pending'
    },
    attempts: { type: Number, default: 0 },
    deliveryToken: { type: String, default: null },
    deliveryStartedAt: { type: Date, default: null },
    nextAttemptAt: { type: Date, default: null },
    emailFlagSynced: { type: Boolean, default: false },
    expiresAt: { type: Date, required: true }
}, {
    timestamps: true,
    versionKey: false
});

schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
schema.index({ deliveryStatus: 1, nextAttemptAt: 1 });

module.exports = mongoose.model(
    'SchedulerNotificationEvent',
    schema,
    'scheduler_notification_events'
);
