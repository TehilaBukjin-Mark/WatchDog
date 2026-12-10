const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const mongoose = require('mongoose');

const User = require('../../../src/models/user.model');
const Product = require('../../../src/models/product.model');
const Notification = require('../../../src/models/notification.model');

const backendRoot = path.resolve(__dirname, '../../..');
const seedScriptPath = path.join(backendRoot, 'scripts', 'seed.js');
const testSeedDbName = `watchdog_seed_test_${Date.now()}-${process.pid}`;

const runSeedProcess = (extraEnv = {}) =>
  spawnSync(process.execPath, [seedScriptPath], {
    cwd: backendRoot,
    encoding: 'utf8',
    env: {
      ...process.env,
      MONGO_URI: `mongodb://localhost:27017/${testSeedDbName}`,
      JWT_SECRET: 'integration-test-jwt-secret',
      ...extraEnv,
    },
  });

describe('Seed Script - MongoDB Integration (Issue 1.2)', () => {
  after(async () => {
    await mongoose.connect(`mongodb://localhost:27017/${testSeedDbName}`);
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });

  it('refuses to run outside development environment or with invalid database name', () => {
    const prodRun = runSeedProcess({
      NODE_ENV: 'production',
      SEED_DATABASE_NAME: testSeedDbName,
    });
    assert.notEqual(prodRun.status, 0);
    assert.match(prodRun.stderr, /Seed is allowed only in development/);

    const badDbRun = runSeedProcess({
      NODE_ENV: 'development',
      SEED_DATABASE_NAME: 'watchdog_production_db',
    });
    assert.notEqual(badDbRun.status, 0);
    assert.match(badDbRun.stderr, /Invalid seed database name/);
  });

  it('seeds demo user, 2 products and 2 notifications idempotently in development mode', async () => {
    const firstRun = runSeedProcess({
      NODE_ENV: 'development',
      SEED_DATABASE_NAME: testSeedDbName,
    });
    assert.equal(firstRun.status, 0, firstRun.stderr);
    assert.match(firstRun.stdout, /Seed completed successfully/);

    const secondRun = runSeedProcess({
      NODE_ENV: 'development',
      SEED_DATABASE_NAME: testSeedDbName,
    });
    assert.equal(secondRun.status, 0, secondRun.stderr);

    await mongoose.connect(`mongodb://localhost:27017/${testSeedDbName}`);
    try {
      const users = await User.find({ email: 'demo@example.com' });
      const products = await Product.find({ userId: users[0]._id });
      const notifications = await Notification.find({ userId: users[0]._id });

      assert.equal(users.length, 1);
      assert.equal(users[0].emailNotificationsEnabled, false);
      assert.equal(products.length, 2);
      assert.equal(notifications.length, 2);
      assert.ok(
        notifications.every((n) => n.dedupKey.startsWith('seed:warranty:'))
      );
    } finally {
      await mongoose.disconnect();
    }
  });
});