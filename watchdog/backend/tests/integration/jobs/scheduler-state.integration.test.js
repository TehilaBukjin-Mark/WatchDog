const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');

const repository = require('../../../src/repositories/scheduler-state.repository');
const SchedulerState = require('../../../src/models/scheduler-state.model');

const dbName = 'watchdog_test_scheduler_' +
    randomUUID().replace(/-/g, '');

const day = '2026-12-30';
const at = ms => new Date(Date.parse('2026-12-30T00:00:00Z') + ms);

before(async () => {
    const uri = process.env.WATCHDOG_TEST_MONGO_URI;
    assert.equal(uri, 'mongodb://127.0.0.1:27017');

    await mongoose.connect(uri, { dbName });
    await SchedulerState.init();
});

beforeEach(async () => {
    await SchedulerState.deleteMany({});
});

after(async () => {
    if (mongoose.connection.readyState === 1) {
        assert.equal(mongoose.connection.name, dbName);
        await mongoose.connection.dropDatabase();
    }

    await mongoose.disconnect();
});

function claim(token, ms = 0, targetDay = day) {
    return repository.claimDailyRun({
        day: targetDay,
        token,
        now: at(ms),
        leaseUntil: at(ms + 1000)
    });
}

test('Only one concurrent request acquires the lease', async () => {
    const results = await Promise.all(
        Array.from({ length: 10 }, (_, i) => claim(`token-${i}`))
    );

    assert.equal(results.filter(r => r.status === 'acquired').length, 1);
    assert.equal(results.filter(r => r.status === 'busy').length, 9);
});

test('Completed day cannot run again but next day can', async () => {
    assert.equal((await claim('first')).status, 'acquired');

    assert.equal(await repository.completeDailyRun({
        token: 'first',
        day,
        now: at(100)
    }), true);

    assert.equal((await claim('second', 200)).status, 'already-completed');

    const next = await claim('third', 86400000, '2026-12-31');

    assert.equal(next.status, 'acquired');
    assert.equal(next.lastCompletedDay, day);
});

test('Failed execution releases lease without marking success', async () => {
    await claim('first');

    assert.equal(await repository.failDailyRun({
        token: 'first',
        now: at(100),
        failedOperations: 3
    }), true);

    const state = await SchedulerState.findById('daily').lean();

    assert.equal(state.lastCompletedDay, null);
    assert.equal(state.lastFailedOperations, 3);
    assert.equal((await claim('retry', 200)).status, 'acquired');
});

test('Expired lease can be recovered and stale worker is rejected', async () => {
    await claim('old');

    assert.equal((await claim('new', 1001)).status, 'acquired');

    assert.equal(await repository.completeDailyRun({
        token: 'old',
        day,
        now: at(1100)
    }), false);

    assert.equal(await repository.renewLease({
        token: 'old',
        now: at(1100),
        leaseUntil: at(3000)
    }), false);

    assert.equal(await repository.failDailyRun({
        token: 'old',
        now: at(1100),
        failedOperations: 1
    }), false);

    assert.equal(await repository.completeDailyRun({
        token: 'new',
        day,
        now: at(1100)
    }), true);
});

test('Renewing lease prevents premature takeover', async () => {
    await claim('first');

    assert.equal(await repository.renewLease({
        token: 'first',
        now: at(500),
        leaseUntil: at(2500)
    }), true);

    assert.equal((await claim('second', 1500)).status, 'busy');
    assert.equal((await claim('third', 2501)).status, 'acquired');
});
