const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/watchdog_test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-wave1';

const env = require('../../../src/config/env');
const { authMiddleware } = require('../../../src/middlewares/auth.middleware');
const { uploadMiddleware } = require('../../../src/middlewares/upload.middleware');
const { errorMiddleware } = require('../../../src/middlewares/error.middleware');
const productRoutes = require('../../../src/modules/products/product.routes');
const notificationRoutes = require('../../../src/modules/notifications/notification.routes');

describe('Upload Middleware & Issue 1.5 Routers - HTTP Integration', () => {
  let server;
  let baseUrl;
  let validToken;

  before(async () => {
    validToken = jwt.sign(
      { userId: '674f1a2b3c4d5e6f7a8b9c01' },
      env.jwtSecret,
      { expiresIn: '1h' }
    );

    const app = express();
    app.use(express.json());

    app.post('/test-upload', uploadMiddleware, (req, res) => {
      res.status(200).json({
        success: true,
        data: {
          files: req.files.map((f) => ({
            originalname: f.originalname,
            mimetype: f.mimetype,
            size: f.size,
            hasBuffer: Buffer.isBuffer(f.buffer),
          })),
        },
      });
    });

    app.get('/api/v1/products/ping', authMiddleware, (req, res) => {
      res.status(200).json({
        success: true,
        data: { userId: req.user.id, routerMounted: Boolean(productRoutes) },
      });
    });

    app.get('/api/v1/notifications/ping', authMiddleware, (req, res) => {
      res.status(200).json({
        success: true,
        data: { userId: req.user.id, routerMounted: Boolean(notificationRoutes) },
      });
    });

    app.use(errorMiddleware);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('accepts image/webp in memoryStorage and preserves file buffer', async () => {
    const form = new FormData();
    form.append(
      'files',
      new Blob([Buffer.from('webp-bytes')], { type: 'image/webp' }),
      'product.webp'
    );

    const res = await fetch(`${baseUrl}/test-upload`, {
      method: 'POST',
      body: form,
    });
    const body = await res.json();

    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.files[0].mimetype, 'image/webp');
    assert.equal(body.data.files[0].hasBuffer, true);
  });

  it('returns 400 VALIDATION_ERROR when file is uploaded under an unexpected field name', async () => {
    const form = new FormData();
    form.append(
      'wrongField',
      new Blob([Buffer.from('data')], { type: 'image/png' }),
      'photo.png'
    );

    const res = await fetch(`${baseUrl}/test-upload`, {
      method: 'POST',
      body: form,
    });
    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
  });

  it('protects products and notifications routes with authMiddleware', async () => {
    const unauthRes = await fetch(`${baseUrl}/api/v1/products/ping`);
    assert.equal(unauthRes.status, 401);

    const authRes = await fetch(`${baseUrl}/api/v1/notifications/ping`, {
      headers: { Authorization: `Bearer ${validToken}` },
    });
    const body = await authRes.json();

    assert.equal(authRes.status, 200);
    assert.equal(body.data.userId, '674f1a2b3c4d5e6f7a8b9c01');
    assert.equal(body.data.routerMounted, true);
  });


    it('returns 400 VALIDATION_ERROR when multipart boundary is missing', async () => {
    const res = await fetch(`${baseUrl}/test-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      body: 'invalid multipart content',
    });

    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(body.error.message, 'Malformed multipart request');
  });

  it('returns 400 VALIDATION_ERROR when multipart body is incomplete', async () => {
    const boundary = 'watchdog-test-boundary';

    const incompleteBody = [
      `--${boundary}`,
      'Content-Disposition: form-data; name="files"; filename="test.png"',
      'Content-Type: image/png',
      '',
      'incomplete file content',
    ].join('\r\n');

    const res = await fetch(`${baseUrl}/test-upload`, {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body: incompleteBody,
    });

    const body = await res.json();

    assert.equal(res.status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(body.error.message, 'Malformed multipart request');
  });
});