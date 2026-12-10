const { describe, it, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { connectDatabase, connectDB } = require('../../../src/config/db');
const env = require('../../../src/config/env');

describe('Config: db.js & env.js (Issue 1.1)', () => {
  const originalRate = process.env.USD_TO_ILS_RATE;
  const originalNodeEnv = process.env.NODE_ENV;
  const originalJwtSecret = process.env.JWT_SECRET;

  afterEach(() => {
    if (originalRate === undefined) delete process.env.USD_TO_ILS_RATE;
    else process.env.USD_TO_ILS_RATE = originalRate;

    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;

    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;

    delete require.cache[require.resolve('../../../src/config/env')];
  });

  it('exports both connectDatabase and connectDB pointing to the same function', () => {
    assert.equal(typeof connectDatabase, 'function');
    assert.equal(connectDB, connectDatabase);
  });

  it('rejects when mongoUri is missing or empty', async () => {
    await assert.rejects(
      () => connectDatabase(''),
      /MONGO_URI is missing in environment variables/
    );
    await assert.rejects(
      () => connectDatabase(null),
      /MONGO_URI is missing in environment variables/
    );
  });

  it('exposes expected environment keys and positive usdToIlsRate default', () => {
    assert.equal(typeof env.nodeEnv, 'string');
    assert.equal(typeof env.port, 'number');
    assert.equal(typeof env.clientUrl, 'string');
    assert.equal(typeof env.mongoUri, 'string');
    assert.equal(typeof env.jwtSecret, 'string');
    assert.equal(typeof env.jwtExpiresIn, 'string');
    assert.ok(Number.isFinite(env.usdToIlsRate) && env.usdToIlsRate > 0);
  });

  it('falls back to 3.65 when USD_TO_ILS_RATE is invalid or non-positive', () => {
    process.env.USD_TO_ILS_RATE = '-5';
    delete require.cache[require.resolve('../../../src/config/env')];
    const reloadedNegative = require('../../../src/config/env');
    assert.equal(reloadedNegative.usdToIlsRate, 3.65);

    process.env.USD_TO_ILS_RATE = 'not-a-number';
    delete require.cache[require.resolve('../../../src/config/env')];
    const reloadedNaN = require('../../../src/config/env');
    assert.equal(reloadedNaN.usdToIlsRate, 3.65);
  });

  it('throws in production when JWT_SECRET is default or missing', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'dev_secret_change_me';
    delete require.cache[require.resolve('../../../src/config/env')];

    assert.throws(
      () => require('../../../src/config/env'),
      /A secure JWT_SECRET is required in production/
    );
  });
});