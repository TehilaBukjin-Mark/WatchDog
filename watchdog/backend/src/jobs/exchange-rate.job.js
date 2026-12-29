const cron = require('node-cron');
const env = require('../config/env');
const exchangeRateService = require('../services-shared/exchange-rate.service');

const DEFAULT_CRON_EXPRESSION = '0 * * * *';

let scheduledTask = null;

async function runExchangeRateJob() {
    if (env.nodeEnv === 'test') return;

    try {
        const info = await exchangeRateService.refreshExchangeRate();

        console.log(
            '[Exchange Rate] USD/ILS:',
            info.rate,
            '| Updated:',
            info.lastUpdate
        );
    } catch (error) {
        console.warn(
            '[Exchange Rate] Refresh failed. Keeping available rate:',
            exchangeRateService.getUsdToIlsRate(),
            '|',
            error.message
        );
    }
}

function startExchangeRateJob(cronExpression = DEFAULT_CRON_EXPRESSION) {
    if (env.nodeEnv === 'test') return null;

    if (scheduledTask) {
        return scheduledTask;
    }

    scheduledTask = cron.schedule(
        cronExpression,
        runExchangeRateJob,
        { timezone: 'UTC' }
    );

    return scheduledTask;
}

function stopExchangeRateJob() {
    if (scheduledTask) {
        scheduledTask.stop();
        scheduledTask = null;
    }
}

module.exports = {
    startExchangeRateJob,
    stopExchangeRateJob,
    runExchangeRateJob,
};
