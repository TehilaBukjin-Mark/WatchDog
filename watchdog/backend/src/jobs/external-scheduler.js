const { randomUUID } = require('node:crypto');
const scheduler = require('./scheduler');
const scheduledNotifications = require('../modules/notifications/scheduled-notification.service');
const stateRepository = require('../repositories/scheduler-state.repository');

const DEFAULT_LEASE_MS = 5 * 60 * 1000;
const DEFAULT_HEARTBEAT_MS = 60 * 1000;

async function runExternalDailyJob({
    clock = () => new Date(),
    leaseMs = DEFAULT_LEASE_MS,
    heartbeatMs = DEFAULT_HEARTBEAT_MS
} = {}) {
    if (
        !Number.isSafeInteger(leaseMs) ||
        !Number.isSafeInteger(heartbeatMs) ||
        heartbeatMs <= 0 ||
        leaseMs <= heartbeatMs
    ) {
        throw new Error('Invalid scheduler lease configuration');
    }

    const referenceDate = clock();
    const day = referenceDate.toISOString().slice(0, 10);
    const token = randomUUID();

    let leaseUntil = new Date(referenceDate.getTime() + leaseMs);

    const claim = await stateRepository.claimDailyRun({
        day,
        token,
        now: referenceDate,
        leaseUntil
    });

    if (claim.status !== 'acquired') {
        return { status: claim.status };
    }

    let leaseLost = false;
    let renewalPromise = null;

    function assertActive() {
        if (clock().getTime() >= leaseUntil.getTime()) {
            leaseLost = true;
        }

        if (leaseLost) {
            throw new Error('Scheduler lease lost');
        }
    }

    const heartbeat = setInterval(() => {
        if (renewalPromise || leaseLost) return;

        renewalPromise = Promise.resolve()
            .then(async () => {
                assertActive();

                const now = clock();
                const nextLeaseUntil = new Date(now.getTime() + leaseMs);

                const renewed = await stateRepository.renewLease({
                    token,
                    now,
                    leaseUntil: nextLeaseUntil
                });

                if (!renewed) {
                    leaseLost = true;
                    return;
                }

                leaseUntil = nextLeaseUntil;
            })
            .catch(() => {
                leaseLost = true;
            })
            .finally(() => {
                renewalPromise = null;
            });
    }, heartbeatMs);

    let summary;

    try {
        assertActive();

        summary = await scheduler.runDailyJobs(referenceDate, {
            assertActive,
            dispatch: scheduledNotifications.dispatchScheduledNotification,
            catchUpFromDay: claim.lastCompletedDay
                ? new Date(
                    Date.parse(claim.lastCompletedDay + 'T00:00:00Z') +
                    86400000
                ).toISOString().slice(0, 10)
                : claim.firstAttemptDay || day
        });
    } catch (error) {
        console.error('[External Scheduler] Execution failed:', error.message);
    } finally {
        clearInterval(heartbeat);

        if (renewalPromise) {
            await renewalPromise;
        }
    }

    if (leaseLost || clock().getTime() >= leaseUntil.getTime()) {
        return { status: 'lease-lost' };
    }

    const failedOperations =
        Number.isSafeInteger(summary?.failedOperations) &&
        summary.failedOperations >= 0
            ? summary.failedOperations
            : 1;

    if (failedOperations > 0) {
        const released = await stateRepository.failDailyRun({
            token,
            now: clock(),
            failedOperations
        });

        return released
            ? { status: 'failed', failedOperations }
            : { status: 'lease-lost' };
    }

    const completed = await stateRepository.completeDailyRun({
        token,
        day,
        now: clock()
    });

    return completed
        ? { status: 'completed', failedOperations: 0 }
        : { status: 'lease-lost' };
}

module.exports = { runExternalDailyJob };
