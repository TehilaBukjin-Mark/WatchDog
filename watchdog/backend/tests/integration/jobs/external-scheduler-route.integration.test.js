const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');

const secret = 'test-only-scheduler-secret-0123456789';

const oldMode = process.env.SCHEDULER_MODE;
const oldSecret = process.env.SCHEDULER_SECRET;

process.env.SCHEDULER_MODE = 'external';
process.env.SCHEDULER_SECRET = secret;

const env = require('../../../src/config/env');
const scheduler = require('../../../src/jobs/external-scheduler');
const fileCleanupJob = require('../../../src/jobs/file-cleanup.job');
const scheduledNotifications = require('../../../src/modules/notifications/scheduled-notification.service');
const appPath = require.resolve('../../../src/app');

let externalServer;
let internalServer;
let queueResult;
let queueCalls;

beforeEach(t => {
    queueResult = { pending: false, failedOperations: 0 };
    queueCalls = 0;
    t.mock.method(fileCleanupJob, 'runFileCleanupJob', async () => {});

    t.mock.method(scheduledNotifications, 'processPendingEmails', async () => {
        queueCalls++;
        return queueResult;
    });
});

async function listen(app) {
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    return server;
}

before(async () => {
    externalServer = await listen(require(appPath));

    env.schedulerMode = 'internal';
    delete require.cache[appPath];

    internalServer = await listen(require(appPath));

    env.schedulerMode = 'external';
});

after(async () => {
    for (const server of [externalServer, internalServer]) {
        if (server) {
            await new Promise(resolve => server.close(resolve));
        }
    }

    if (oldMode === undefined) delete process.env.SCHEDULER_MODE;
    else process.env.SCHEDULER_MODE = oldMode;

    if (oldSecret === undefined) delete process.env.SCHEDULER_SECRET;
    else process.env.SCHEDULER_SECRET = oldSecret;
});

async function request(server, authorization, method = 'POST') {
    const response = await fetch(
        `http://127.0.0.1:${server.address().port}/api/v1/internal/jobs/daily`,
        {
            method,
            headers: authorization ? { Authorization: authorization } : {}
        }
    );

    return {
        status: response.status,
        body: await response.json()
    };
}

test('Missing, incorrect and malformed authorization are rejected', async t => {
    const run = t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'completed'
    }));

    for (const header of [undefined, 'Bearer wrong-secret', `Basic ${secret}`]) {
        assert.equal((await request(externalServer, header)).status, 401);
    }

    assert.equal(run.mock.calls.length, 0);
});

test('Valid secret allows execution', async t => {
    const run = t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'completed',
        failedOperations: 0
    }));

    const response = await request(externalServer, `Bearer ${secret}`);

    assert.equal(response.status, 200);
    assert.equal(response.body.data.status, 'completed');
    assert.equal(run.mock.calls.length, 1);
});

test('Completed day returns success without requiring another retry', async t => {
    t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'already-completed'
    }));

    assert.equal(
        (await request(externalServer, `Bearer ${secret}`)).status,
        200
    );
});

for (const status of ['busy', 'failed', 'lease-lost']) {
    test(`${status} returns HTTP 503`, async t => {
        t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
            status
        }));

        assert.equal(
            (await request(externalServer, `Bearer ${secret}`)).status,
            503
        );
    });
}

test('Unexpected errors are hidden from the caller', async t => {
    t.mock.method(scheduler, 'runExternalDailyJob', async () => {
        throw new Error('Sensitive internal error');
    });

    const response = await request(externalServer, `Bearer ${secret}`);

    assert.equal(response.status, 503);
    assert.ok(!JSON.stringify(response.body).includes('Sensitive internal error'));
});

test('Endpoint is unavailable in internal mode', async t => {
    const run = t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'completed'
    }));

    assert.equal(
        (await request(internalServer, `Bearer ${secret}`)).status,
        404
    );

    assert.equal(run.mock.calls.length, 0);
});

test('GET cannot trigger the scheduler', async t => {
    const run = t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'completed'
    }));

    assert.equal(
        (await request(externalServer, `Bearer ${secret}`, 'GET')).status,
        404
    );

    assert.equal(run.mock.calls.length, 0);
});


test('Completed day still processes pending email queue', async t => {
    t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'already-completed'
    }));

    queueResult = { pending: true, failedOperations: 0 };

    const response = await request(externalServer, `Bearer ${secret}`);

    assert.equal(response.status, 503);
    assert.equal(queueCalls, 1);
});

test('Email queue failure requests another trigger', async t => {
    t.mock.method(scheduler, 'runExternalDailyJob', async () => ({
        status: 'completed'
    }));

    queueResult = { pending: false, failedOperations: 1 };

    const response = await request(externalServer, `Bearer ${secret}`);

    assert.equal(response.status, 503);
    assert.equal(queueCalls, 1);
});
