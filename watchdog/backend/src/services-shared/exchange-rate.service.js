const env = require('../config/env');

const EXCHANGE_RATE_API =
    'https://boi.org.il/PublicApi/GetExchangeRates';

const REQUEST_TIMEOUT_MS = 5000;

function createExchangeRateService({
    getFallbackRate = () => env.usdToIlsRate,
    fetchImpl = globalThis.fetch,
    timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
    let lastSuccessfulRate = null;
    let activeRequest = null;

    function getExchangeRateInfo() {
        return lastSuccessfulRate
            ? { ...lastSuccessfulRate }
            : {
                rate: getFallbackRate(),
                source: 'configured',
                lastUpdate: null,
            };
    }

    function getUsdToIlsRate() {
        return getExchangeRateInfo().rate;
    }

    function refreshExchangeRate() {
        if (activeRequest) {
            return activeRequest;
        }

        activeRequest = Promise.resolve()
            .then(async () => {
                const response = await fetchImpl(EXCHANGE_RATE_API, {
                    headers: { Accept: 'application/json' },
                    signal: AbortSignal.timeout(timeoutMs),
                });

                if (!response.ok) {
                    throw new Error(
                        'Exchange rate API returned HTTP ' + response.status
                    );
                }

                const data = await response.json();

                const usd = Array.isArray(data?.exchangeRates)
                    ? data.exchangeRates.find(item => item?.key === 'USD')
                    : null;

                const rate = usd?.currentExchangeRate;
                const timestamp = Date.parse(usd?.lastUpdate);

                if (
                    !Number.isFinite(rate) ||
                    rate <= 0 ||
                    !Number.isFinite(timestamp) ||
                    (usd?.unit !== undefined && usd.unit !== 1)
                ) {
                    throw new Error('Invalid USD exchange rate response');
                }

                if (
                    lastSuccessfulRate &&
                    timestamp < Date.parse(lastSuccessfulRate.lastUpdate)
                ) {
                    return getExchangeRateInfo();
                }

                lastSuccessfulRate = {
                    rate,
                    source: 'bank-of-israel',
                    lastUpdate: new Date(timestamp).toISOString(),
                };

                return getExchangeRateInfo();
            })
            .finally(() => {
                activeRequest = null;
            });

        return activeRequest;
    }

    return {
        getExchangeRateInfo,
        getUsdToIlsRate,
        refreshExchangeRate,
    };
}

module.exports = {
    ...createExchangeRateService(),
    createExchangeRateService,
};
