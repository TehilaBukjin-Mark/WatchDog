const SchedulerState = require('../models/scheduler-state.model');

const JOB_ID = 'daily';

async function ensureState(day) {
    try {
        await SchedulerState.updateOne(
            { _id: JOB_ID },
            { $setOnInsert: { _id: JOB_ID, firstAttemptDay: day } },
            { upsert: true }
        );
    } catch (error) {
        if (error.code !== 11000 || error.keyPattern?._id !== 1) {
            throw error;
        }
    }
}

async function claimDailyRun({ day, token, now, leaseUntil }) {
    await ensureState(day);

    const state = await SchedulerState.findOneAndUpdate(
        {
            _id: JOB_ID,
            $and: [
                {
                    $or: [
                        { leaseUntil: null },
                        { leaseUntil: { $lte: now } }
                    ]
                },
                {
                    $or: [
                        { lastCompletedDay: null },
                        { lastCompletedDay: { $lt: day } }
                    ]
                }
            ]
        },
        {
            $set: {
                leaseToken: token,
                leaseUntil,
                attemptedDay: day,
                lastAttemptAt: now
            }
        },
        { returnDocument: 'after', runValidators: true }
    ).lean();

    if (state) {
        return {
            status: 'acquired',
            lastCompletedDay: state.lastCompletedDay,
            firstAttemptDay: state.firstAttemptDay
        };
    }

    const current = await SchedulerState.findById(JOB_ID).lean();

    return {
        status: current?.lastCompletedDay &&
            current.lastCompletedDay >= day
            ? 'already-completed'
            : 'busy'
    };
}

function activeLease(token, now) {
    return {
        _id: JOB_ID,
        leaseToken: token,
        leaseUntil: { $gt: now }
    };
}

async function renewLease({ token, now, leaseUntil }) {
    const result = await SchedulerState.updateOne(
        activeLease(token, now),
        { $set: { leaseUntil } }
    );

    return result.matchedCount === 1;
}

async function completeDailyRun({ token, day, now }) {
    const result = await SchedulerState.updateOne(
        { ...activeLease(token, now), attemptedDay: day },
        {
            $set: {
                lastCompletedDay: day,
                lastCompletedAt: now,
                leaseToken: null,
                leaseUntil: null
            }
        }
    );

    return result.matchedCount === 1;
}

async function failDailyRun({ token, now, failedOperations }) {
    const result = await SchedulerState.updateOne(
        activeLease(token, now),
        {
            $set: {
                lastFailedAt: now,
                lastFailedOperations: failedOperations,
                leaseToken: null,
                leaseUntil: null
            }
        }
    );

    return result.matchedCount === 1;
}

module.exports = {
    claimDailyRun,
    renewLease,
    completeDailyRun,
    failDailyRun
};
