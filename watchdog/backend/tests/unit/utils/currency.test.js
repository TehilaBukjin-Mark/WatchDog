const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');

const {
  convertToILS,
  roundAmount,
  getUsdToIlsRate,
} = require('../../../src/utils/currency');

const currencyPath = require.resolve('../../../src/utils/currency');

const readConfiguredRate = (rawRate) => {
  // A fresh process tests the real environment loading without changing
  // process.env, module caches or the project's .env file in this test process.
  const child = spawnSync(process.execPath, [
    '-e',
    `const currency = require(${JSON.stringify(currencyPath)});
     process.stdout.write(JSON.stringify({
       rate: currency.getUsdToIlsRate(),
       converted: currency.convertToILS(10, 'USD'),
     }));`,
  ], {
    env: {
      ...process.env,
      NODE_ENV: 'test',
      STORAGE_DRIVER: 'local',
      USD_TO_ILS_RATE: rawRate,
    },
    encoding: 'utf8',
  });

  assert.ifError(child.error);
  assert.equal(child.status, 0, child.stderr);
  return JSON.parse(child.stdout);
};

describe('Currency conversion edge cases (Issue 5.1)', () => {
  it('reads a valid USD_TO_ILS_RATE from the process environment', () => {
    assert.deepEqual(readConfiguredRate('4.25'), { rate: 4.25, converted: 42.5 });
  });

  it('falls back to the configured default for empty, zero, negative and non-finite rates', () => {
    for (const rate of ['', '0', '-1', 'Infinity', 'NaN']) {
      assert.deepEqual(readConfiguredRate(rate), { rate: 3.65, converted: 36.5 });
    }
  });

  it('converts USD using the configured rate when no explicit rate is given', () => {
    const rate = getUsdToIlsRate();
    const expected = roundAmount(25 * rate);

    assert.equal(convertToILS(25, 'USD'), expected);
  });

  it('never applies the exchange rate to an ILS amount', () => {
    assert.equal(convertToILS(42.5, 'ILS', 4.25), 42.5);
    assert.equal(convertToILS(42.567, 'ILS', 4.25), 42.57);
  });

  it('supports an explicit exchange rate and rounds the converted amount to two decimals', () => {
    assert.equal(convertToILS(9.99, 'USD', 3.65), 36.46);
    assert.equal(convertToILS(0.01, 'USD', 3.65), 0.04);
  });

  it('rounds a half-agora upward even when floating-point multiplication is slightly below the tie', () => {
    assert.equal(convertToILS(0.70, 'USD', 3.65), 2.56);
    assert.equal(convertToILS(4.10, 'USD', 3.65), 14.97);
    assert.equal(roundAmount(10.075), 10.08);
  });

  it('rounds ordinary amounts down or up to the nearest agora', () => {
    assert.equal(roundAmount(12.344), 12.34);
    assert.equal(roundAmount(12.346), 12.35);
  });

  it('returns zero for zero and non-finite amounts without exposing NaN or negative zero', () => {
    for (const amount of [0, -0, NaN, Infinity, -Infinity]) {
      assert.equal(convertToILS(amount, 'USD', 4.25), 0);
      assert.equal(roundAmount(amount), 0);
    }
  });

  it('rejects unsupported currencies even when the amount is zero', () => {
    assert.throws(
      () => convertToILS(100, 'EUR'),
      { statusCode: 400, code: 'VALIDATION_ERROR' }
    );
    assert.throws(
      () => convertToILS(0, 'EUR'),
      { statusCode: 400, code: 'VALIDATION_ERROR' }
    );
  });
});
