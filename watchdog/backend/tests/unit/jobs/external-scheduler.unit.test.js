const { test } = require('node:test');
const assert = require('node:assert/strict');

const scheduler = require('../../../src/jobs/scheduler');
const repository = require('../../../src/repositories/scheduler-state.repository');
const { runExternalDailyJob } = require('../../../src/jobs/external-scheduler');

function arrange(t, overrides = {}) {
    const mocks = {};

    for (const [owner, name, implementation] of [
        [repository, 'claimDailyRun', async () => ({ status: 'acquired' })],
        [repository, 'renewLease', async () => true],
        [repository, 'completeDailyRun', async () => true],
        [repository, 'failDailyRun', async () => true],
        [scheduler, 'runDailyJobs', async () => ({ failedOperations: 0 })]
    ]) {
        mocks[name] = t.mock.method(
            owner, name, overrides[name] || implementation
        );
    }

    return mocks;
}

const count = (mocks, name) => mocks[name].mock.calls.length;

test('Successful execution is marked completed', async t => {
    const mocks = arrange(t);

    const result = await runExternalDailyJob();

    assert.equal(result.status, 'completed');
    assert.equal(count(mocks, 'runDailyJobs'), 1);
    assert.equal(count(mocks, 'completeDailyRun'), 1);
    assert.equal(count(mocks, 'failDailyRun'), 0);

    assert.equal(
        mocks.claimDailyRun.mock.calls[0].arguments[0].token,
        mocks.completeDailyRun.mock.calls[0].arguments[0].token
    );
});

for (const status of ['busy', 'already-completed']) {
    test(`${status} prevents business logic execution`, async t => {
        const mocks = arrange(t, {
            claimDailyRun: async () => ({ status })
        });

        assert.equal((await runExternalDailyJob()).status, status);
        assert.equal(count(mocks, 'runDailyJobs'), 0);
        assert.equal(count(mocks, 'completeDailyRun'), 0);
    });
}

test('Partial failures do not mark the day completed', async t => {
    const mocks = arrange(t, {
        runDailyJobs: async () => ({ failedOperations: 3 })
    });

    const result = await runExternalDailyJob();

    assert.deepEqual(result, { status: 'failed', failedOperations: 3 });
    assert.equal(count(mocks, 'completeDailyRun'), 0);
    assert.equal(count(mocks, 'failDailyRun'), 1);
});

test('Unexpected exception releases the lease as failed', async t => {
    const mocks = arrange(t, {
        runDailyJobs: async () => {
            throw new Error('Simulated scheduler failure');
        }
    });

    assert.equal((await runExternalDailyJob()).status, 'failed');
    assert.equal(count(mocks, 'failDailyRun'), 1);
    assert.equal(count(mocks, 'completeDailyRun'), 0);
});

test('Missing failure summary cannot be treated as success', async t => {
    const mocks = arrange(t, {
        runDailyJobs: async () => ({})
    });

    assert.equal((await runExternalDailyJob()).status, 'failed');
    assert.equal(count(mocks, 'completeDailyRun'), 0);
});

for (const renewed of [true, false]) {
    test(`Heartbeat renewal result: ${renewed}`, { timeout: 5000 }, async t => {
        let release;
        const gate = new Promise(resolve => { release = resolve; });

        const mocks = arrange(t, {
            renewLease: async () => {
                setImmediate(release);
                return renewed;
            },
            runDailyJobs: async (_, { assertActive }) => {
                await gate;
                assertActive();
                return { failedOperations: 0 };
            }
        });

        const result = await runExternalDailyJob({
            heartbeatMs: 10,
            leaseMs: 30000
        });

        assert.ok(count(mocks, 'renewLease') >= 1);
        assert.equal(result.status, renewed ? 'completed' : 'lease-lost');
        assert.equal(count(mocks, 'completeDailyRun'), renewed ? 1 : 0);
    });
}

test('Expired lease cannot mark execution completed', async t => {
    let now = Date.now();

    const mocks = arrange(t, {
        runDailyJobs: async () => {
            now += 600000;
            return { failedOperations: 0 };
        }
    });

    const result = await runExternalDailyJob({
        clock: () => new Date(now)
    });

    assert.equal(result.status, 'lease-lost');
    assert.equal(count(mocks, 'completeDailyRun'), 0);
});

test('Rejected completion is reported as lease lost', async t => {
    arrange(t, {
        completeDailyRun: async () => false
    });

    assert.equal((await runExternalDailyJob()).status, 'lease-lost');
});
