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

// force client.js to use real apiClient over HTTP
globalThis.__VITE_ENV__ = { DEV: true, VITE_USE_MOCK_API: 'false' };

const { default: apiClient } = await import('../../src/api/apiClient.js');
const authApi = await import('../../src/api/auth.api.js');
const userApi = await import('../../src/api/user.api.js');
const { TOKEN_STORAGE_KEY } = await import('../../src/constants/auth.constants.js');

const VALID_TOKEN = 'integration-jwt-token';
const VALID_RESET_TOKEN = 'valid-reset-token';
const VALID_VERIFY_TOKEN = 'valid-verify-token';

function readJsonBody(req) {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      resolve(raw ? JSON.parse(raw) : {});
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

describe('Frontend Auth & Profile - Real HTTP Integration (Issue 2.5)', () => {
  let server;
  let originalBaseURL;
  let state;

  function resetServerState() {
    state = {
      user: {
        _id: '507f1f77bcf86cd799439011',
        name: 'Ayala Cohen',
        email: 'ayala@example.com',
        pendingEmail: null,
        emailNotificationsEnabled: true,
      },
      password: 'Password123!',
    };
  }

  before(async () => {
    resetServerState();

    server = http.createServer(async (req, res) => {
      const url = req.url;
      const method = req.method;
      const authHeader = req.headers.authorization;
      const body = await readJsonBody(req);

      const requireAuth = () => {
        if (authHeader !== `Bearer ${VALID_TOKEN}`) {
          sendJson(res, 401, {
            success: false,
            error: { code: 'UNAUTHORIZED', message: 'Authentication required', details: [] },
          });
          return false;
        }
        return true;
      };

      if (method === 'POST' && url === '/api/v1/auth/register') {
        if (body.email === state.user.email) {
          return sendJson(res, 409, {
            success: false,
            error: { code: 'EMAIL_ALREADY_EXISTS', message: 'Email already exists', details: [] },
          });
        }
        const created = {
          _id: '507f1f77bcf86cd799439099',
          name: body.name,
          email: body.email,
          pendingEmail: null,
          emailNotificationsEnabled: true,
        };
        return sendJson(res, 201, {
          success: true,
          data: { token: VALID_TOKEN, user: created },
        });
      }

      if (method === 'POST' && url === '/api/v1/auth/login') {
        if (body.email !== state.user.email || body.password !== state.password) {
          return sendJson(res, 401, {
            success: false,
            error: { code: 'INVALID_CREDENTIALS', message: 'Invalid credentials', details: [] },
          });
        }
        return sendJson(res, 200, {
          success: true,
          data: { token: VALID_TOKEN, user: state.user },
        });
      }

      if (method === 'POST' && url === '/api/v1/auth/forgot-password') {
        return sendJson(res, 200, {
          success: true,
          data: { message: 'If an account exists, a reset link was sent.' },
        });
      }

      if (method === 'POST' && url === '/api/v1/auth/reset-password') {
        if (body.token !== VALID_RESET_TOKEN) {
          return sendJson(res, 400, {
            success: false,
            error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Invalid token', details: [] },
          });
        }
        state.password = body.newPassword;
        return sendJson(res, 200, {
          success: true,
          data: { message: 'Password reset successful' },
        });
      }

      if (method === 'GET' && url === '/api/v1/users/me') {
        if (!requireAuth()) return;
        return sendJson(res, 200, { success: true, data: { user: state.user } });
      }

      if (method === 'PATCH' && url === '/api/v1/users/me') {
        if (!requireAuth()) return;
        if (body.name !== undefined) state.user.name = body.name;
        if (body.emailNotificationsEnabled !== undefined) {
          state.user.emailNotificationsEnabled = body.emailNotificationsEnabled;
        }
        return sendJson(res, 200, { success: true, data: { user: state.user } });
      }

      if (method === 'PATCH' && url === '/api/v1/users/me/password') {
        if (!requireAuth()) return;
        if (body.currentPassword !== state.password) {
          return sendJson(res, 401, {
            success: false,
            error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect', details: [] },
          });
        }
        state.password = body.newPassword;
        return sendJson(res, 200, { success: true, data: { message: 'Password updated' } });
      }

      if (method === 'POST' && url === '/api/v1/users/me/email-change') {
        if (!requireAuth()) return;
        if (body.currentPassword !== state.password) {
          return sendJson(res, 401, {
            success: false,
            error: { code: 'INVALID_CREDENTIALS', message: 'Current password is incorrect', details: [] },
          });
        }
        if (body.newEmail === 'taken@example.com') {
          return sendJson(res, 409, {
            success: false,
            error: { code: 'EMAIL_ALREADY_EXISTS', message: 'Email already exists', details: [] },
          });
        }
        state.user.pendingEmail = body.newEmail;
        return sendJson(res, 200, {
          success: true,
          data: { pendingEmail: state.user.pendingEmail },
        });
      }

      if (method === 'POST' && url === '/api/v1/users/verify-email-change') {
        if (body.token !== VALID_VERIFY_TOKEN || !state.user.pendingEmail) {
          return sendJson(res, 400, {
            success: false,
            error: { code: 'INVALID_OR_EXPIRED_TOKEN', message: 'Invalid token', details: [] },
          });
        }
        state.user.email = state.user.pendingEmail;
        state.user.pendingEmail = null;
        return sendJson(res, 200, {
          success: true,
          data: { email: state.user.email },
        });
      }

      return sendJson(res, 404, {
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found', details: [] },
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    originalBaseURL = apiClient.defaults.baseURL;
    apiClient.defaults.baseURL = `http://127.0.0.1:${port}/api/v1`;
  });

  after(async () => {
    apiClient.defaults.baseURL = originalBaseURL;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    storage.clear();
    resetServerState();
  });

  it('registers a new user and rejects duplicate email with 409', async () => {
    const created = await authApi.register({
      name: 'New User',
      email: 'new@example.com',
      password: 'Password123!',
    });
    assert.equal(created.success, true);
    assert.equal(created.data.token, VALID_TOKEN);
    assert.equal(created.data.user.email, 'new@example.com');

    await assert.rejects(
      () => authApi.register({ name: 'Dup', email: 'ayala@example.com', password: 'Password123!' }),
      (err) => err.status === 409 && err.error.code === 'EMAIL_ALREADY_EXISTS'
    );
  });

  it('logs in, persists token, and accesses protected /users/me', async () => {
    await assert.rejects(
      () => userApi.getMe(),
      (err) => err.status === 401 && err.error.code === 'UNAUTHORIZED'
    );

    await assert.rejects(
      () => authApi.login({ email: 'ayala@example.com', password: 'wrong' }),
      (err) => err.status === 401 && err.error.code === 'INVALID_CREDENTIALS'
    );

    const loginRes = await authApi.login({
      email: 'ayala@example.com',
      password: 'Password123!',
    });
    assert.equal(loginRes.data.token, VALID_TOKEN);

    localStorage.setItem(TOKEN_STORAGE_KEY, loginRes.data.token);
    const meRes = await userApi.getMe();
    assert.equal(meRes.data.user.email, 'ayala@example.com');
  });

  it('updates profile details and password over HTTP with Bearer token', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, VALID_TOKEN);

    const updated = await userApi.updateProfile({
      name: 'Ayala Updated',
      emailNotificationsEnabled: false,
    });
    assert.equal(updated.data.user.name, 'Ayala Updated');
    assert.equal(updated.data.user.emailNotificationsEnabled, false);

    await assert.rejects(
      () => userApi.changePassword({ currentPassword: 'wrong', newPassword: 'NewPassword123!' }),
      (err) => err.status === 401 && err.error.code === 'INVALID_CREDENTIALS'
    );

    const passRes = await userApi.changePassword({
      currentPassword: 'Password123!',
      newPassword: 'NewPassword123!',
    });
    assert.equal(passRes.success, true);
  });

  it('completes email change request and token verification flow', async () => {
    localStorage.setItem(TOKEN_STORAGE_KEY, VALID_TOKEN);

    await assert.rejects(
      () => userApi.requestEmailChange({ newEmail: 'taken@example.com', currentPassword: 'Password123!' }),
      (err) => err.status === 409 && err.error.code === 'EMAIL_ALREADY_EXISTS'
    );

    const reqRes = await userApi.requestEmailChange({
      newEmail: 'updated@example.com',
      currentPassword: 'Password123!',
    });
    assert.equal(reqRes.data.pendingEmail, 'updated@example.com');

    await assert.rejects(
      () => userApi.verifyEmailChange({ token: 'bad-token' }),
      (err) => err.status === 400 && err.error.code === 'INVALID_OR_EXPIRED_TOKEN'
    );

    const verifyRes = await userApi.verifyEmailChange({ token: VALID_VERIFY_TOKEN });
    assert.equal(verifyRes.data.email, 'updated@example.com');

    const meRes = await userApi.getMe();
    assert.equal(meRes.data.user.email, 'updated@example.com');
    assert.equal(meRes.data.user.pendingEmail, null);
  });

  it('handles forgot-password and reset-password flows', async () => {
    const forgotRes = await authApi.forgotPassword({ email: 'ayala@example.com' });
    assert.equal(forgotRes.success, true);

    await assert.rejects(
      () => authApi.resetPassword({ token: 'bad-token', newPassword: 'ResetPass123!' }),
      (err) => err.status === 400 && err.error.code === 'INVALID_OR_EXPIRED_TOKEN'
    );

    const resetRes = await authApi.resetPassword({
      token: VALID_RESET_TOKEN,
      newPassword: 'ResetPass123!',
    });
    assert.equal(resetRes.success, true);

    const loginRes = await authApi.login({
      email: 'ayala@example.com',
      password: 'ResetPass123!',
    });
    assert.equal(loginRes.data.token, VALID_TOKEN);
  });
});