const cron = require('node-cron');
const fileCleanupService = require('../services-shared/file-cleanup.service');

const DEFAULT_CRON_EXPRESSION = '* * * * *';

let scheduledTask = null;
let activeCleanupPromise = null;

async function runFileCleanupJob() {
    if (activeCleanupPromise) {
        return activeCleanupPromise;
    }

    activeCleanupPromise = Promise.resolve()
        .then(() => fileCleanupService.processPendingCleanupTasks())
        .catch(error => {
            console.error('[File Cleanup] Job failed:', error);
        })
        .finally(() => {
            activeCleanupPromise = null;
        });

    return activeCleanupPromise;
}

function startFileCleanupJob(cronExpression = DEFAULT_CRON_EXPRESSION) {
    if (scheduledTask) {
        return scheduledTask;
    }

    scheduledTask = cron.schedule(
        cronExpression,
        runFileCleanupJob,
        { timezone: 'UTC' }
    );

    return scheduledTask;
}

function stopFileCleanupJob() {
    if (scheduledTask) {
        scheduledTask.stop();
        scheduledTask = null;
    }
}

module.exports = {
    startFileCleanupJob,
    stopFileCleanupJob,
    runFileCleanupJob,
};
