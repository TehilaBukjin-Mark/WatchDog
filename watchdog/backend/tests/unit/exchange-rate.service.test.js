const test = require('node:test');
const assert = require('node:assert/strict');

const {
    createExchangeRateService
} = require('../../src/services-shared/exchange-rate.service');

const validResponse = (rate = 3.321, date = '2026-12-29T13:21:08Z') => ({
    ok: true,
    json: async () => ({
        exchangeRates: [{
            key: 'USD',
            currentExchangeRate: rate,
            unit: 1,
            lastUpdate: date
        }]
    })
});

test('uses configured rate before first refresh', () => {
    const service = createExchangeRateService({
        getFallbackRate: () => 3.65
    });

    assert.equal(service.getUsdToIlsRate(), 3.65);
    assert.equal(service.getExchangeRateInfo().source, 'configured');
});

test('reads the current fallback instead of capturing its initial value', () => {
    let rate = 3.65;

    const service = createExchangeRateService({
        getFallbackRate: () => rate
    });

    rate = 4;
    assert.equal(service.getUsdToIlsRate(), 4);
});

test('fetches and caches a valid Bank of Israel rate', async () => {
    const service = createExchangeRateService({
        fetchImpl: async (url, options) => {
            assert.equal(
                url,
                'https://boi.org.il/PublicApi/GetExchangeRates'
            );
            assert.ok(options.signal instanceof AbortSignal);
            return validResponse();
        }
    });

    await service.refreshExchangeRate();

    assert.equal(service.getUsdToIlsRate(), 3.321);
    assert.equal(service.getExchangeRateInfo().source, 'bank-of-israel');
});

test('updates the cached rate on a successful refresh', async () => {
    let response = validResponse();

    const service = createExchangeRateService({
        fetchImpl: async () => response
    });

    await service.refreshExchangeRate();

    response = validResponse(3.4, '2026-12-30T13:21:08Z');

    await service.refreshExchangeRate();

    assert.equal(service.getUsdToIlsRate(), 3.4);
});

test('preserves the last valid rate on network failure', async () => {
    let fail = false;

    const service = createExchangeRateService({
        fetchImpl: async () => {
            if (fail) throw new Error('Network unavailable');
            return validResponse();
        }
    });

    await service.refreshExchangeRate();

    fail = true;

    await assert.rejects(() => service.refreshExchangeRate());

    assert.equal(service.getUsdToIlsRate(), 3.321);
});

test('uses the fallback when the first request fails', async () => {
    const service = createExchangeRateService({
        getFallbackRate: () => 3.65,
        fetchImpl: async () => {
            throw new Error('Network unavailable');
        }
    });

    await assert.rejects(() => service.refreshExchangeRate());

    assert.equal(service.getUsdToIlsRate(), 3.65);
});

test('rejects invalid exchange rates', async () => {
    for (const rate of [0, -1, null, NaN, Infinity, 'invalid']) {
        const service = createExchangeRateService({
            getFallbackRate: () => 3.65,
            fetchImpl: async () => validResponse(rate)
        });

        await assert.rejects(() => service.refreshExchangeRate());

        assert.equal(service.getUsdToIlsRate(), 3.65);
    }
});

test('rejects invalid publication dates', async () => {
    const service = createExchangeRateService({
        fetchImpl: async () => validResponse(3.321, 'invalid-date')
    });

    await assert.rejects(() => service.refreshExchangeRate());
});

test('rejects unsuccessful HTTP responses', async () => {
    const service = createExchangeRateService({
        fetchImpl: async () => ({
            ok: false,
            status: 503
        })
    });

    await assert.rejects(() => service.refreshExchangeRate(), /503/);
});

test('does not replace a newer rate with outdated data', async () => {
    let response = validResponse();

    const service = createExchangeRateService({
        fetchImpl: async () => response
    });

    await service.refreshExchangeRate();

    response = validResponse(4, '2026-12-28T13:21:08Z');

    await service.refreshExchangeRate();

    assert.equal(service.getUsdToIlsRate(), 3.321);
});

test('deduplicates concurrent refresh requests', async () => {
    let requests = 0;

    const service = createExchangeRateService({
        fetchImpl: async () => {
            requests++;
            return validResponse();
        }
    });

    await Promise.all([
        service.refreshExchangeRate(),
        service.refreshExchangeRate(),
        service.refreshExchangeRate()
    ]);

    assert.equal(requests, 1);
    assert.equal(service.getUsdToIlsRate(), 3.321);
});
