const test = require('node:test');
const assert = require('node:assert/strict');
const cron = require('node-cron');

const env = require('../../src/config/env');
const service = require('../../src/services-shared/exchange-rate.service');

const {
    startExchangeRateJob,
    stopExchangeRateJob,
    runExchangeRateJob
} = require('../../src/jobs/exchange-rate.job');

test('disables automatic updates in test environment', async t => {
    const original = env.nodeEnv;
    env.nodeEnv = 'test';
    t.after(() => { env.nodeEnv = original; });

    const refresh = t.mock.method(service, 'refreshExchangeRate');
    const schedule = t.mock.method(cron, 'schedule');

    await runExchangeRateJob();

    assert.equal(startExchangeRateJob(), null);
    assert.equal(refresh.mock.callCount(), 0);
    assert.equal(schedule.mock.callCount(), 0);
});

test('schedules one automatic update every hour', t => {
    const original = env.nodeEnv;
    env.nodeEnv = 'development';

    const stop = t.mock.fn();
    const schedule = t.mock.method(cron, 'schedule', () => ({ stop }));

    t.after(() => {
        stopExchangeRateJob();
        env.nodeEnv = original;
    });

    const first = startExchangeRateJob();
    const second = startExchangeRateJob();

    assert.equal(first, second);
    assert.equal(schedule.mock.callCount(), 1);
    assert.equal(schedule.mock.calls[0].arguments[0], '0 * * * *');

    stopExchangeRateJob();
    assert.equal(stop.mock.callCount(), 1);
});

test('refreshes the exchange rate when the job runs', async t => {
    const original = env.nodeEnv;
    env.nodeEnv = 'development';
    t.after(() => { env.nodeEnv = original; });

    const refresh = t.mock.method(
        service,
        'refreshExchangeRate',
        async () => ({ rate: 3.321, lastUpdate: '2026-12-29' })
    );

    await runExchangeRateJob();

    assert.equal(refresh.mock.callCount(), 1);
});

test('handles API failure without interrupting the application', async t => {
    const original = env.nodeEnv;
    env.nodeEnv = 'development';
    t.after(() => { env.nodeEnv = original; });

    t.mock.method(service, 'refreshExchangeRate', async () => {
        throw new Error('API unavailable');
    });

    t.mock.method(console, 'warn', () => {});

    await assert.doesNotReject(() => runExchangeRateJob());
});
