import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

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
const {
  default: mockClient,
  resetMockStore,
} = await import('../../src/mocks/mockClient.js');
const mockData = await import('../../src/mocks/mockData.js');

describe('Frontend API Client & Mock Layer - Unit Tests (Issue 1.5)', () => {
  beforeEach(() => {
    storage.clear();
    resetMockStore();
  });

  it('configures apiClient with default baseURL and 60s timeout', () => {
    assert.equal(apiClient.defaults.baseURL, 'http://localhost:5000/api/v1');
    assert.equal(apiClient.defaults.timeout, 60000);
  });

  it('injects Bearer token from localStorage in request interceptor when present', () => {
    const reqHandler = apiClient.interceptors.request.handlers[0].fulfilled;

    const withoutToken = reqHandler({ headers: {} });
    assert.equal(withoutToken.headers.Authorization, undefined);

    localStorage.setItem('watchdog_token', 'jwt-demo-token');
    const withToken = reqHandler({ headers: {} });
    assert.equal(withToken.headers.Authorization, 'Bearer jwt-demo-token');
  });

  it('unwraps response.data and normalizes API, HTTP and network errors', async () => {
    const { fulfilled, rejected } = apiClient.interceptors.response.handlers[0];

    const unwrapped = fulfilled({ data: { success: true, data: { ok: 1 } } });
    assert.deepEqual(unwrapped, { success: true, data: { ok: 1 } });

    const backendEnvelope = {
      success: false,
      error: { code: 'UNAUTHORIZED', message: 'Token invalid', details: [] },
    };
    await assert.rejects(
      () => rejected({ response: { status: 401, data: backendEnvelope } }),
      (err) =>
        err.success === false &&
        err.status === 401 &&
        err.error.code === backendEnvelope.error.code &&
        err.error.message === backendEnvelope.error.message &&
        err.isRawHttpError === undefined
    );

    await assert.rejects(
      () => rejected({ response: { status: 502 }, message: 'Bad Gateway' }),
      (err) =>
        err.success === false &&
        err.status === 502 &&
        err.error.code === 'REQUEST_ERROR' &&
        err.error.message === 'Bad Gateway' &&
        err.isRawHttpError === true
    );

    await assert.rejects(
      () => rejected({ message: 'Network Error' }),
      (err) =>
        err.success === false &&
        err.status === null &&
        err.error.code === 'NETWORK_ERROR' &&
        err.error.message === 'Network Error'
    );

    await assert.rejects(
      () => rejected({ code: 'ECONNABORTED', message: 'timeout of 60000ms exceeded' }),
      (err) =>
        err.success === false &&
        err.status === null &&
        err.error.code === 'REQUEST_TIMEOUT'
    );
  });

  it('matches API contract field conventions (_id, ISO 8601 UTC dates, ILS/USD) in mockData', () => {
    const sub = mockData.mockSubscriptionsResponse.data.subscriptions[0];
    const prod = mockData.mockProductsResponse.data.products[0];
    const notif = mockData.mockNotificationsResponse.data.notifications[0];
    const user = mockData.mockUserResponse.data.user;

    assert.ok(sub._id && prod._id && notif._id && user._id);
    assert.ok(['ILS', 'USD'].includes(sub.currency));
    assert.match(sub.nextBillingDate, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    assert.match(prod.warrantyEndDate, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  });

  it('returns cloned responses from mockClient and throws RESOURCE_NOT_FOUND on unknown endpoints', async () => {
    const first = await mockClient.get('/subscriptions');
    first.data.subscriptions[0].name = 'Mutated';

    const second = await mockClient.get('/subscriptions');
    assert.equal(second.data.subscriptions[0].name, 'Netflix');

    localStorage.setItem('watchdog_token', 'mock-jwt-token');
    const userRes = await mockClient.get('/users/me');
    assert.equal(userRes.success, true);

    await assert.rejects(
      () => mockClient.get('/unknown-endpoint'),
      (err) => err.success === false && err.error.code === 'RESOURCE_NOT_FOUND' &&
        err.error.message === 'Route not found'
    );
  });

  it('uses backend wording for mock authentication errors and password reset', async () => {
    await assert.rejects(
      () => mockClient.get('/users/me'),
      { status: 401, error: {
        code: 'UNAUTHORIZED',
        message: 'Authentication token is required',
        details: [],
      } }
    );
    await assert.rejects(
      () => mockClient.post('/auth/login', {}),
      { status: 400, error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid input data',
        details: [{ field: 'email', message: 'Email and password are required' }],
      } }
    );

    const resetRequest = await mockClient.post('/auth/forgot-password', { email: 'user@example.com' });
    assert.equal(resetRequest.data.message, 'If the email exists, a password reset link has been sent');

    const reset = await mockClient.post('/auth/reset-password', { token: 'mock-reset-token' });
    assert.equal(reset.data.message, 'Password reset successfully');
  });

  it('loads every notification type and supporting records for the notification tester', async () => {
    await assert.rejects(
      () => mockClient.post('/auth/login', {
        email: mockData.MOCK_NOTIFICATION_TESTER_EMAIL,
        password: 'incorrect-password',
      }),
      (error) =>
        error.status === 401 &&
        error.error?.code === 'INVALID_CREDENTIALS'
    );

    const login = await mockClient.post('/auth/login', {
      email: mockData.MOCK_NOTIFICATION_TESTER_EMAIL,
      password: mockData.MOCK_NOTIFICATION_TESTER_PASSWORD,
    });
    assert.equal(login.data.user._id, mockData.MOCK_NOTIFICATION_TESTER_ID);

    localStorage.setItem('watchdog_token', login.data.token);

    const profile = await mockClient.get('/users/me');
    assert.equal(profile.data.user.email, mockData.MOCK_NOTIFICATION_TESTER_EMAIL);

    const subscriptions = await mockClient.get('/subscriptions');
    assert.equal(subscriptions.data.subscriptions.length, 4);

    const pending = await mockClient.get(
      `/subscriptions/${mockData.mockNotificationTesterPendingSubscription._id}`
    );
    const testerParticipant = pending.data.participants.find(
      (participant) =>
        participant.userId === mockData.MOCK_NOTIFICATION_TESTER_ID
    );
    assert.equal(testerParticipant.invitationStatus, 'Pending');

    const products = await mockClient.get('/products');
    assert.deepEqual(
      products.data.products.map((product) => product.daysUntilExpiration),
      [1, 30]
    );

    const notifications = await mockClient.get('/notifications');
    assert.deepEqual(
      new Set(notifications.data.notifications.map(({ type }) => type)),
      new Set([
        'SubscriptionBilling',
        'OfferEnding',
        'WarrantyExpiring',
        'SharedInvite',
        'SharedUpdate',
      ])
    );
    assert.ok(notifications.data.notifications.some(({ emailSent }) => emailSent));
    assert.ok(notifications.data.notifications.some(({ emailSent }) => !emailSent));
    assert.ok(notifications.data.notifications.some(({ canNavigate }) => canNavigate));
    assert.ok(notifications.data.notifications.some(({ canNavigate }) => !canNavigate));
    assert.ok(notifications.data.notifications.some(({ isRead }) => isRead));
    assert.ok(notifications.data.notifications.some(({ isRead }) => !isRead));
    assert.equal(
      notifications.meta.unreadCount,
      notifications.data.notifications.filter(({ isRead }) => !isRead).length
    );
  });

  it('switches client.js between mockClient and apiClient based on DEV and VITE_USE_MOCK_API', async () => {
    const { selectClient } = await import('../../src/api/client.js');

    assert.equal(selectClient({ DEV: true, VITE_USE_MOCK_API: 'true' }), mockClient);
    assert.equal(selectClient({ DEV: true, VITE_USE_MOCK_API: 'false' }), apiClient);
    assert.equal(selectClient({ DEV: false, VITE_USE_MOCK_API: 'true' }), apiClient);
  });
});
