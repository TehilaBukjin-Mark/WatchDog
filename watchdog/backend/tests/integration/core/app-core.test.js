const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const app = require('../../../src/app');

describe('Express Core HTTP Integration Tests (Issue 1.3)', () => {
  let server;
  let baseUrl;

  before(async () => {
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/v1/health returns 200 with standard success envelope', async () => {
    const res = await fetch(`${baseUrl}/api/v1/health`);
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.deepEqual(body, {
      success: true,
      data: { status: 'ok', apiVersion: 'v1' },
      meta: {},
    });
  });

  it('returns 404 RESOURCE_NOT_FOUND for unknown endpoints', async () => {
    const res = await fetch(`${baseUrl}/api/v1/route-that-does-not-exist`);
    const body = await res.json();

    assert.equal(res.status, 404);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'RESOURCE_NOT_FOUND');
  });

  it('blocks protected routes when token is missing or expired', async () => {
    const noTokenRes = await fetch(`${baseUrl}/api/v1/users/me`);
    const noTokenBody = await noTokenRes.json();
    assert.equal(noTokenRes.status, 401);
    assert.equal(noTokenBody.error.code, 'UNAUTHORIZED');

    const expiredToken = jwt.sign(
      { userId: '674f1a2b3c4d5e6f7a8b9c01' },
      env.jwtSecret,
      { expiresIn: -5 }
    );
    const expiredRes = await fetch(`${baseUrl}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    const expiredBody = await expiredRes.json();
    assert.equal(expiredRes.status, 401);
    assert.equal(expiredBody.error.code, 'TOKEN_EXPIRED');
  });
});