const mongoose = require('mongoose');

const schedulerStateSchema = new mongoose.Schema({
    _id: { type: String, required: true },
    lastCompletedDay: { type: String, default: null },
    firstAttemptDay: { type: String, default: null },
    lastCompletedAt: { type: Date, default: null },
    attemptedDay: { type: String, default: null },
    lastAttemptAt: { type: Date, default: null },
    leaseToken: { type: String, default: null },
    leaseUntil: { type: Date, default: null },
    lastFailedAt: { type: Date, default: null },
    lastFailedOperations: { type: Number, default: 0 }
}, {
    versionKey: false
});

module.exports = mongoose.model(
    'SchedulerState',
    schedulerStateSchema,
    'scheduler_states'
);
