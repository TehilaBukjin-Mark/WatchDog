const { describe, it, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const cron = require('node-cron');
const fileCleanupService = require('../../../src/services-shared/file-cleanup.service');

const {
    startFileCleanupJob,
    stopFileCleanupJob,
    runFileCleanupJob,
} = require('../../../src/jobs/file-cleanup.job');

describe('File Cleanup Job (Issue 4.2)', () => {
    afterEach(() => {
        stopFileCleanupJob();
        mock.restoreAll();
    });

    it('registers a cleanup job every minute in UTC', () => {
        const task = { stop: mock.fn() };
        const schedule = mock.method(cron, 'schedule', () => task);

        startFileCleanupJob();

        assert.equal(schedule.mock.callCount(), 1);
        const [expression, callback, options] =
            schedule.mock.calls[0].arguments;

        assert.equal(expression, '* * * * *');
        assert.equal(typeof callback, 'function');
        assert.equal(options.timezone, 'UTC');
    });

    it('prevents duplicate scheduler registration and supports stopping', () => {
        const task = { stop: mock.fn() };
        const schedule = mock.method(cron, 'schedule', () => task);

        assert.equal(startFileCleanupJob(), task);
        assert.equal(startFileCleanupJob(), task);
        assert.equal(schedule.mock.callCount(), 1);

        stopFileCleanupJob();
        assert.equal(task.stop.mock.callCount(), 1);

        startFileCleanupJob();
        assert.equal(schedule.mock.callCount(), 2);
    });

    it('processes pending cleanup tasks through the scheduled callback', async () => {
        const process = mock.method(
            fileCleanupService,
            'processPendingCleanupTasks',
            async () => {}
        );

        const schedule = mock.method(cron, 'schedule', () => ({
            stop: mock.fn(),
        }));

        startFileCleanupJob();

        const callback = schedule.mock.calls[0].arguments[1];
        await callback();

        assert.equal(process.mock.callCount(), 1);
    });

    it('prevents overlapping cleanup executions', async () => {
        let release;
        const pending = new Promise(resolve => {
            release = resolve;
        });

        const process = mock.method(
            fileCleanupService,
            'processPendingCleanupTasks',
            () => pending
        );

        const first = runFileCleanupJob();
        const second = runFileCleanupJob();

        await Promise.resolve();

        try {
            assert.equal(process.mock.callCount(), 1);
        } finally {
            release();
            await Promise.all([first, second]);
        }

        await runFileCleanupJob();
        assert.equal(process.mock.callCount(), 2);
    });

    it('isolates failures and allows subsequent executions', async () => {
        const log = mock.method(console, 'error', () => {});

        const process = mock.method(
            fileCleanupService,
            'processPendingCleanupTasks',
            async () => {
                throw new Error('Temporary database failure');
            }
        );

        await assert.doesNotReject(runFileCleanupJob);
        assert.equal(log.mock.callCount(), 1);

        process.mock.mockImplementation(async () => {});

        await assert.doesNotReject(runFileCleanupJob);
        assert.equal(process.mock.callCount(), 2);
        assert.equal(log.mock.callCount(), 1);
    });
});
