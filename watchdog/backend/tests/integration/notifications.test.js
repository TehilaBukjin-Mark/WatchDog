const { test, before, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');

const env = require('../../src/config/env');

const notificationRepositoryPath = require.resolve(
    '../../src/repositories/notification.repository'
);

const originalRepositoryCache =
    require.cache[notificationRepositoryPath];

const mockNotificationRepository = {};

require.cache[notificationRepositoryPath] = {
    id: notificationRepositoryPath,
    filename: notificationRepositoryPath,
    loaded: true,
    exports: mockNotificationRepository
};

const notificationRoutes = require(
    '../../src/modules/notifications/notification.routes'
);

const { errorMiddleware } = require(
    '../../src/middlewares/error.middleware'
);

const USER_ID = '507f1f77bcf86cd799439012';
const OTHER_USER_ID = '507f1f77bcf86cd799439013';
const NOTIFICATION_ID = '507f1f77bcf86cd799439011';

const NOTIFICATION = {
    _id: NOTIFICATION_ID,
    userId: USER_ID,
    type: 'SubscriptionBilling',
    title: 'Upcoming payment',
    message: 'Your subscription payment is approaching',
    relatedEntityId: null,
    relatedEntityType: null,
    emailSent: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    dedupKey: 'integration-test'
};

const token = jwt.sign(
    { userId: USER_ID },
    env.jwtSecret,
    { expiresIn: '1h' }
);

const app = express();

app.use(express.json());
app.use('/api/v1/notifications', notificationRoutes);
app.use(errorMiddleware);

let server;
let baseUrl;

before(async () => {
    await new Promise((resolve, reject) => {
        server = app.listen(0, '127.0.0.1', resolve);
        server.once('error', reject);
    });

    const { port } = server.address();

    baseUrl = `http://127.0.0.1:${port}/api/v1/notifications`;
});

beforeEach(() => {
    for (const key of Object.keys(mockNotificationRepository)) {
        delete mockNotificationRepository[key];
    }
});

after(async () => {
    if (server) {
        await new Promise((resolve, reject) => {
            server.close((error) => {
                if (error) {
                    reject(error);
                } else {
                    resolve();
                }
            });
        });
    }

    if (originalRepositoryCache) {
        require.cache[notificationRepositoryPath] =
            originalRepositoryCache;
    } else {
        delete require.cache[notificationRepositoryPath];
    }
});

async function request(method, path = '', authenticated = true) {
    const headers = {};

    if (authenticated) {
        headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers
    });

    const body = await response.json();

    return {
        status: response.status,
        body
    };
}


// Test 1: List notifications

test('GET /notifications returns user notifications', async (t) => {
    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => [NOTIFICATION]);

    const { status, body } = await request('GET');

    assert.equal(status, 200);
    assert.equal(body.success, true);
    assert.equal(body.meta.totalCount, 1);

    assert.deepEqual(body.data.notifications, [{
        _id: NOTIFICATION_ID,
        type: NOTIFICATION.type,
        title: NOTIFICATION.title,
        message: NOTIFICATION.message,
        relatedEntityId: null,
        relatedEntityType: null,
        emailSent: false,
        canNavigate: false,
        createdAt: NOTIFICATION.createdAt
    }]);

    assert.deepEqual(
        mockNotificationRepository.findUserNotifications.mock.calls[0].arguments,
        [USER_ID]
    );
});


// Test 2: Authentication required

test('GET /notifications rejects unauthenticated requests', async (t) => {
    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => []);

    const { status, body } = await request('GET', '', false);

    assert.equal(status, 401);
    assert.equal(body.success, false);

    assert.equal(
        mockNotificationRepository.findUserNotifications.mock.callCount(),
        0
    );
});


// Test 3: Delete owned notification

test('DELETE /notifications/:id deletes an owned notification', async (t) => {
    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => NOTIFICATION);

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => true);

    const { status, body } = await request(
        'DELETE',
        `/${NOTIFICATION_ID}`
    );

    assert.equal(status, 200);

    assert.deepEqual(body, {
        success: true,
        message: 'Notification deleted'
    });

    assert.deepEqual(
        mockNotificationRepository.deleteNotificationById.mock.calls[0].arguments,
        [NOTIFICATION_ID, USER_ID]
    );
});


// Test 4: Forbidden deletion

test('DELETE /notifications/:id rejects deletion by another user', async (t) => {
    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => ({
            ...NOTIFICATION,
            userId: OTHER_USER_ID
        }));

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => true);

    const { status, body } = await request(
        'DELETE',
        `/${NOTIFICATION_ID}`
    );

    assert.equal(status, 403);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'FORBIDDEN');

    assert.equal(
        mockNotificationRepository.deleteNotificationById.mock.callCount(),
        0
    );
});


// Test 5: Notification not found

test('DELETE /notifications/:id returns 404 for missing notification', async (t) => {
    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => null);

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => true);

    const { status, body } = await request(
        'DELETE',
        `/${NOTIFICATION_ID}`
    );

    assert.equal(status, 404);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'RESOURCE_NOT_FOUND');

    assert.equal(
        mockNotificationRepository.deleteNotificationById.mock.callCount(),
        0
    );
});


// Test 6: Delete all notifications

test('DELETE /notifications deletes all notifications for the user', async (t) => {
    mockNotificationRepository.deleteAllUserNotifications =
        t.mock.fn(async () => 3);

    const { status, body } = await request('DELETE');

    assert.equal(status, 200);

    assert.deepEqual(body, {
        success: true,
        message: 'All notifications deleted',
        data: {
            deletedCount: 3
        }
    });

    assert.deepEqual(
        mockNotificationRepository.deleteAllUserNotifications.mock.calls[0].arguments,
        [USER_ID]
    );
});
test('DELETE /notifications/:id returns 400 VALIDATION_ERROR for invalid ObjectId', async (t) => {
    mockNotificationRepository.findNotificationById = t.mock.fn();

    const { status, body } = await request('DELETE', '/invalid-mongo-id');

    assert.equal(status, 400);
    assert.equal(body.success, false);
    assert.equal(body.error.code, 'VALIDATION_ERROR');
    assert.equal(mockNotificationRepository.findNotificationById.mock.callCount(), 0);
});

test('GET /notifications returns empty list and totalCount 0 when user has no notifications', async (t) => {
    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => []);

    const { status, body } = await request('GET');

    assert.equal(status, 200);
    assert.equal(body.success, true);
    assert.deepEqual(body.data.notifications, []);
    assert.equal(body.meta.totalCount, 0);
});