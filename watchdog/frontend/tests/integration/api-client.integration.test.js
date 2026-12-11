import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, val) => storage.set(key, String(val)),
    removeItem: (key) => storage.delete(key),
    clear: () => storage.clear(),
  },
});

const { default: apiClient } = await import('../../src/api/apiClient.js');

describe('Frontend apiClient - Real HTTP Server Integration (Issue 1.5)', () => {
  let server;
  let originalBaseUrl;

  before(async () => {
    server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');

      if (req.url === '/api/v1/users/me') {
        const auth = req.headers.authorization;
        if (auth !== 'Bearer valid-integration-token') {
          res.statusCode = 401;
          res.end(
            JSON.stringify({
              success: false,
              error: {
                code: 'UNAUTHORIZED',
                message: 'חסר טוקן אימות',
                details: [],
              },
            })
          );
          return;
        }

        res.statusCode = 200;
        res.end(
          JSON.stringify({
            success: true,
            data: { user: { _id: '674f1a2b3c4d5e6f7a8b9c01', name: 'Ayala Biton' } },
            meta: {},
          })
        );
        return;
      }

      if (req.url === '/api/v1/raw-500') {
        res.statusCode = 500;
        res.end('Internal Server Error');
        return;
      }

      res.statusCode = 404;
      res.end(
        JSON.stringify({
          success: false,
          error: {
            code: 'RESOURCE_NOT_FOUND',
            message: 'הנתיב המבוקש לא נמצא',
            details: [],
          },
        })
      );
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    originalBaseUrl = apiClient.defaults.baseURL;
    apiClient.defaults.baseURL = `http://127.0.0.1:${server.address().port}/api/v1`;
  });

  beforeEach(() => {
    storage.clear();
  });

  after(async () => {
    apiClient.defaults.baseURL = originalBaseUrl;
    await new Promise((resolve) => server.close(resolve));
  });

  it('attaches Bearer token from localStorage over HTTP and unwraps Success Envelope', async () => {
    localStorage.setItem('watchdog_token', 'valid-integration-token');

    const result = await apiClient.get('/users/me');
    assert.equal(result.success, true);
    assert.equal(result.data.user.name, 'Ayala Biton');
  });

  it('preserves backend Error Envelope on 401 and 404 responses', async () => {
    await assert.rejects(
      () => apiClient.get('/users/me'),
      (err) => err.success === false && err.error.code === 'UNAUTHORIZED'
    );

    await assert.rejects(
      () => apiClient.get('/non-existent'),
      (err) => err.success === false && err.error.code === 'RESOURCE_NOT_FOUND'
    );
  });

  it('normalizes non-JSON 500 server responses into REQUEST_ERROR', async () => {
    await assert.rejects(
      () => apiClient.get('/raw-500'),
      (err) => err.success === false && err.error.code === 'REQUEST_ERROR'
    );
  });
});
