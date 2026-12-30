const express = require('express');
const { createHash, timingSafeEqual } = require('node:crypto');
const env = require('../config/env');
const externalScheduler = require('./external-scheduler');
const fileCleanupJob = require('./file-cleanup.job');
const scheduledNotifications = require('../modules/notifications/scheduled-notification.service');
const { AppError } = require('../utils/AppError');

const router = express.Router();

function isAuthorized(header) {
    const match = /^Bearer (\S+)$/i.exec(header || '');

    if (!match || !env.schedulerSecret) return false;

    const digest = value =>
        createHash('sha256').update(value).digest();

    return timingSafeEqual(
        digest(match[1]),
        digest(env.schedulerSecret)
    );
}

router.post('/daily', async (req, res, next) => {
    if (env.schedulerMode !== 'external') {
        return next(new AppError(404, 'RESOURCE_NOT_FOUND', 'Route not found'));
    }

    if (!isAuthorized(req.get('Authorization'))) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Unauthorized scheduler request'));
    }

    try {
        const result = await externalScheduler.runExternalDailyJob();

        const emailDelivery = ['busy', 'lease-lost'].includes(result.status)
            ? null
            : await scheduledNotifications.processPendingEmails();

        if (emailDelivery) {
            await fileCleanupJob.runFileCleanupJob();
        }

        if (
            ['completed', 'already-completed'].includes(result.status) &&
            emailDelivery &&
            !emailDelivery.pending &&
            emailDelivery.failedOperations === 0
        ) {
            return res.status(200).json({
                success: true,
                data: { ...result, emailDelivery },
                meta: {}
            });
        }

        return next(new AppError(
            503,
            'SCHEDULER_RETRY_REQUIRED',
            'Daily job did not complete successfully'
        ));
    } catch {
        return next(new AppError(
            503,
            'SCHEDULER_UNAVAILABLE',
            'Scheduler temporarily unavailable'
        ));
    }
});

module.exports = router;
