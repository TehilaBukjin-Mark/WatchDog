const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const notificationRepositoryPath = require.resolve(
    '../../src/repositories/notification.repository'
);

const userRepositoryPath = require.resolve(
    '../../src/repositories/user.repository'
);

const emailServicePath = require.resolve(
    '../../src/services-shared/email.service'
);

const servicePath = require.resolve(
    '../../src/modules/notifications/notification.service'
);

const mockNotificationRepository = {};
const mockUserRepository = {};
const mockEmailService = {};

const originalNotificationRepositoryCache =
    require.cache[notificationRepositoryPath];

const originalUserRepositoryCache =
    require.cache[userRepositoryPath];

const originalEmailServiceCache =
    require.cache[emailServicePath];

const originalServiceCache =
    require.cache[servicePath];

require.cache[notificationRepositoryPath] = {
    id: notificationRepositoryPath,
    filename: notificationRepositoryPath,
    loaded: true,
    exports: mockNotificationRepository,
};

require.cache[userRepositoryPath] = {
    id: userRepositoryPath,
    filename: userRepositoryPath,
    loaded: true,
    exports: mockUserRepository,
};

require.cache[emailServicePath] = {
    id: emailServicePath,
    filename: emailServicePath,
    loaded: true,
    exports: mockEmailService,
};

delete require.cache[servicePath];

const notificationService = require(servicePath);

beforeEach(() => {
    for (const key of Object.keys(mockNotificationRepository)) {
        delete mockNotificationRepository[key];
    }

    for (const key of Object.keys(mockUserRepository)) {
        delete mockUserRepository[key];
    }

    for (const key of Object.keys(mockEmailService)) {
        delete mockEmailService[key];
    }
});

after(() => {
    if (originalNotificationRepositoryCache) {
        require.cache[notificationRepositoryPath] =
            originalNotificationRepositoryCache;
    } else {
        delete require.cache[notificationRepositoryPath];
    }

    if (originalUserRepositoryCache) {
        require.cache[userRepositoryPath] =
            originalUserRepositoryCache;
    } else {
        delete require.cache[userRepositoryPath];
    }

    if (originalEmailServiceCache) {
        require.cache[emailServicePath] =
            originalEmailServiceCache;
    } else {
        delete require.cache[emailServicePath];
    }

    if (originalServiceCache) {
        require.cache[servicePath] =
            originalServiceCache;
    } else {
        delete require.cache[servicePath];
    }
});

const USER_ID = '507f1f77bcf86cd799439012';
const NOTIFICATION_ID = '507f1f77bcf86cd799439011';
const OTHER_USER_ID = '507f1f77bcf86cd799439013';
const NOTIFICATION_DATA = {
    userId: USER_ID,
    type: 'SubscriptionBilling',
    title: 'Upcoming payment',
    message: 'Your subscription payment is approaching',
    relatedEntityId: '507f1f77bcf86cd799439014',
    relatedEntityType: 'Subscription',
    dedupKey: 'subscription-billing-test'
};

test('listNotifications returns user notifications', async (t) => {
    const notifications = [
        {
            _id: NOTIFICATION_ID,
            userId: USER_ID,
            title: 'Upcoming payment',
            message: 'Your subscription payment is approaching',
            emailSent: false
        }
    ];

    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => notifications);

    const result = await notificationService.listNotifications(USER_ID);

    assert.equal(
        mockNotificationRepository.findUserNotifications.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotificationRepository.findUserNotifications.mock.calls[0].arguments,
        [USER_ID]
    );

    assert.deepEqual(result, notifications.map((notification) => ({
        ...notification,
        isRead: false,
        canNavigate: false
    })));
});

test('listNotifications preserves read state and treats legacy values as unread', async (t) => {
    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => [
            { _id: 'read', isRead: true },
            { _id: 'unread', isRead: false },
            { _id: 'legacy' },
        ]);

    const result = await notificationService.listNotifications(USER_ID);

    assert.deepEqual(
        result.map(({ isRead }) => isRead),
        [true, false, false]
    );
});

test('markNotificationRead returns an owned notification as read', async (t) => {
    const notification = {
        _id: NOTIFICATION_ID,
        userId: USER_ID,
        isRead: true,
    };

    mockNotificationRepository.markNotificationRead =
        t.mock.fn(async () => notification);

    const result = await notificationService.markNotificationRead(
        NOTIFICATION_ID,
        USER_ID
    );

    assert.equal(result.isRead, true);
    assert.deepEqual(
        mockNotificationRepository.markNotificationRead.mock.calls[0].arguments,
        [NOTIFICATION_ID, USER_ID, true]
    );
});

test('markNotificationRead returns 403 for a notification owned by another user', async (t) => {
    mockNotificationRepository.markNotificationRead =
        t.mock.fn(async () => null);
    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => ({
            _id: NOTIFICATION_ID,
            userId: '507f1f77bcf86cd799439099',
        }));

    await assert.rejects(
        () => notificationService.markNotificationRead(
            NOTIFICATION_ID,
            USER_ID,
            false
        ),
        {
            statusCode: 403,
            code: 'FORBIDDEN',
        }
    );
    assert.deepEqual(
        mockNotificationRepository.findNotificationById.mock.calls[0].arguments,
        [NOTIFICATION_ID]
    );
});

test('markNotificationRead returns 404 for a missing notification', async (t) => {
    mockNotificationRepository.markNotificationRead =
        t.mock.fn(async () => null);
    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => null);

    await assert.rejects(
        () => notificationService.markNotificationRead(
            NOTIFICATION_ID,
            USER_ID
        ),
        {
            statusCode: 404,
            code: 'RESOURCE_NOT_FOUND',
        }
    );
});

test('deleteNotification deletes a notification owned by the user', async (t) => {
    const notification = {
        _id: NOTIFICATION_ID,
        userId: USER_ID
    };

    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => notification);

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => true);

    await notificationService.deleteNotification(
        NOTIFICATION_ID,
        USER_ID
    );

    assert.equal(
        mockNotificationRepository.findNotificationById.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotificationRepository.findNotificationById.mock.calls[0].arguments,
        [NOTIFICATION_ID]
    );

    assert.equal(
        mockNotificationRepository.deleteNotificationById.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotificationRepository.deleteNotificationById.mock.calls[0].arguments,
        [NOTIFICATION_ID, USER_ID]
    );
});

test('deleteNotification rejects deletion by another user', async (t) => {
    const notification = {
        _id: NOTIFICATION_ID,
        userId: OTHER_USER_ID
    };

    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => notification);

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => true);

    await assert.rejects(
        () => notificationService.deleteNotification(
            NOTIFICATION_ID,
            USER_ID
        ),
        {
            statusCode: 403,
            code: 'FORBIDDEN'
        }
    );

    assert.equal(
        mockNotificationRepository.deleteNotificationById.mock.callCount(),
        0
    );
});

test('deleteNotification rejects when notification does not exist', async (t) => {
    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => null);

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => true);

    await assert.rejects(
        () => notificationService.deleteNotification(
            NOTIFICATION_ID,
            USER_ID
        ),
        {
            statusCode: 404,
            code: 'RESOURCE_NOT_FOUND'
        }
    );

    assert.equal(
        mockNotificationRepository.deleteNotificationById.mock.callCount(),
        0
    );
});

test('deleteNotification rejects when notification disappears before deletion', async (t) => {
    const notification = {
        _id: NOTIFICATION_ID,
        userId: USER_ID
    };

    mockNotificationRepository.findNotificationById =
        t.mock.fn(async () => notification);

    mockNotificationRepository.deleteNotificationById =
        t.mock.fn(async () => false);

    await assert.rejects(
        () => notificationService.deleteNotification(
            NOTIFICATION_ID,
            USER_ID
        ),
        {
            statusCode: 404,
            code: 'RESOURCE_NOT_FOUND'
        }
    );

    assert.equal(
        mockNotificationRepository.deleteNotificationById.mock.callCount(),
        1
    );
});

test('deleteAllNotifications returns the number of deleted notifications', async (t) => {
    mockNotificationRepository.deleteAllUserNotifications =
        t.mock.fn(async () => 3);

    const result =
        await notificationService.deleteAllNotifications(USER_ID);

    assert.equal(
        mockNotificationRepository.deleteAllUserNotifications.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotificationRepository.deleteAllUserNotifications.mock.calls[0].arguments,
        [USER_ID]
    );

    assert.equal(result, 3);
});

test('dispatchNotification skips duplicate notifications', async (t) => {
    mockNotificationRepository.createNotification =
        t.mock.fn(async () => null);

    mockUserRepository.findUserById =
        t.mock.fn(async () => null);

    mockEmailService.sendEmail =
        t.mock.fn(async () => {});

    mockNotificationRepository.markNotificationEmailSent =
        t.mock.fn(async () => {});

    const result = await notificationService.dispatchNotification(
        NOTIFICATION_DATA
    );

    assert.equal(
        mockNotificationRepository.createNotification.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotificationRepository.createNotification.mock.calls[0].arguments,
        [NOTIFICATION_DATA]
    );

    assert.equal(result, null);

    assert.equal(
        mockUserRepository.findUserById.mock.callCount(),
        0
    );

    assert.equal(
        mockEmailService.sendEmail.mock.callCount(),
        0
    );

    assert.equal(
        mockNotificationRepository.markNotificationEmailSent.mock.callCount(),
        0
    );
});

test('dispatchNotification skips email when email notifications are disabled', async (t) => {
    const notification = {
        ...NOTIFICATION_DATA,
        _id: NOTIFICATION_ID,
        emailSent: false
    };

    const user = {
        _id: USER_ID,
        email: 'user@example.com',
        emailNotificationsEnabled: false
    };

    mockNotificationRepository.createNotification =
        t.mock.fn(async () => notification);

    mockUserRepository.findUserById =
        t.mock.fn(async () => user);

    mockEmailService.sendEmail =
        t.mock.fn(async () => {});

    mockNotificationRepository.markNotificationEmailSent =
        t.mock.fn(async () => {});

    const result = await notificationService.dispatchNotification(
        NOTIFICATION_DATA
    );

    assert.equal(
        mockNotificationRepository.createNotification.mock.callCount(),
        1
    );

    assert.equal(
        mockUserRepository.findUserById.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockUserRepository.findUserById.mock.calls[0].arguments,
        [USER_ID]
    );

    assert.equal(
        mockEmailService.sendEmail.mock.callCount(),
        0
    );

    assert.equal(
        mockNotificationRepository.markNotificationEmailSent.mock.callCount(),
        0
    );

    assert.deepEqual(result, notification);
    assert.equal(result.emailSent, false);
});

test('dispatchNotification sends email and marks notification as sent', async (t) => {
    const notification = {
        ...NOTIFICATION_DATA,
        _id: NOTIFICATION_ID,
        emailSent: false
    };

    const user = {
        _id: USER_ID,
        email: 'user@example.com',
        emailNotificationsEnabled: true
    };

    mockNotificationRepository.createNotification =
        t.mock.fn(async () => notification);

    mockUserRepository.findUserById =
        t.mock.fn(async () => user);

    mockEmailService.sendEmail =
        t.mock.fn(async () => {});

    mockNotificationRepository.markNotificationEmailSent =
        t.mock.fn(async () => {});

    const result = await notificationService.dispatchNotification(
        NOTIFICATION_DATA
    );

    assert.equal(
        mockNotificationRepository.createNotification.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockUserRepository.findUserById.mock.calls[0].arguments,
        [USER_ID]
    );

    assert.equal(
        mockEmailService.sendEmail.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockEmailService.sendEmail.mock.calls[0].arguments,
        [{
            to: user.email,
            subject: NOTIFICATION_DATA.title,
            text: NOTIFICATION_DATA.message
        }]
    );

    assert.equal(
        mockNotificationRepository.markNotificationEmailSent.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotificationRepository.markNotificationEmailSent.mock.calls[0].arguments,
        [NOTIFICATION_ID]
    );

    assert.equal(result._id, NOTIFICATION_ID);
    assert.equal(result.emailSent, true);
});
test('dispatchNotification preserves notification when email sending fails', async (t) => {
    const notification = {
        ...NOTIFICATION_DATA,
        _id: NOTIFICATION_ID,
        emailSent: false
    };

    const user = {
        _id: USER_ID,
        email: 'user@example.com',
        emailNotificationsEnabled: true
    };

    mockNotificationRepository.createNotification =
        t.mock.fn(async () => notification);

    mockUserRepository.findUserById =
        t.mock.fn(async () => user);

    mockEmailService.sendEmail =
        t.mock.fn(async () => {
            throw new Error('SMTP provider unavailable');
        });

    mockNotificationRepository.markNotificationEmailSent =
        t.mock.fn(async () => {});

    const consoleErrorMock =
        t.mock.method(console, 'error', () => {});

    const result = await notificationService.dispatchNotification(
        NOTIFICATION_DATA
    );

    assert.equal(
        mockNotificationRepository.createNotification.mock.callCount(),
        1
    );

    assert.equal(
        mockEmailService.sendEmail.mock.callCount(),
        1
    );

    assert.equal(
        mockNotificationRepository.markNotificationEmailSent.mock.callCount(),
        0
    );

    assert.equal(consoleErrorMock.mock.callCount(), 1);

    assert.deepEqual(result, notification);
    assert.equal(result.emailSent, false);
});

test('dispatchNotification skips email when recipient user is not found', async (t) => {
    const notification = {
        ...NOTIFICATION_DATA,
        _id: NOTIFICATION_ID,
        emailSent: false
    };

    mockNotificationRepository.createNotification =
        t.mock.fn(async () => notification);

    mockUserRepository.findUserById =
        t.mock.fn(async () => null);

    mockEmailService.sendEmail =
        t.mock.fn(async () => {});

    mockNotificationRepository.markNotificationEmailSent =
        t.mock.fn(async () => {});

    const result = await notificationService.dispatchNotification(
        NOTIFICATION_DATA
    );

    assert.equal(mockUserRepository.findUserById.mock.callCount(), 1);
    assert.equal(mockEmailService.sendEmail.mock.callCount(), 0);
    assert.equal(mockNotificationRepository.markNotificationEmailSent.mock.callCount(), 0);
    assert.deepEqual(result, notification);
    assert.equal(result.emailSent, false);
});


test('listNotifications resolves entity access in batches without duplicate IDs', async (t) => {
    const subscriptionRepository = require('../../src/repositories/subscription.repository');
    const productRepository = require('../../src/repositories/product.repository');

    const accessibleSub = '507f1f77bcf86cd799439021';
    const inaccessibleSub = '507f1f77bcf86cd799439022';
    const accessibleProduct = '507f1f77bcf86cd799439023';
    const inaccessibleProduct = '507f1f77bcf86cd799439024';

    const notifications = [
        { relatedEntityType: 'Subscription', relatedEntityId: accessibleSub },
        { relatedEntityType: 'Subscription', relatedEntityId: accessibleSub },
        { relatedEntityType: 'Subscription', relatedEntityId: inaccessibleSub },
        { relatedEntityType: 'Product', relatedEntityId: accessibleProduct },
        { relatedEntityType: 'Product', relatedEntityId: inaccessibleProduct },
        { relatedEntityType: null, relatedEntityId: null }
    ];

    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => notifications);

    const subscriptionLookup = t.mock.method(
        subscriptionRepository,
        'findAccessibleSubscriptionIds',
        async () => [accessibleSub]
    );

    const productLookup = t.mock.method(
        productRepository,
        'findAccessibleProductIds',
        async () => [accessibleProduct]
    );

    const result = await notificationService.listNotifications(USER_ID);

    assert.deepEqual(
        result.map((notification) => notification.canNavigate),
        [true, true, false, true, false, false]
    );
    assert.ok(
        result.every((notification) => notification.isRead === false)
    );

    assert.equal(subscriptionLookup.mock.callCount(), 1);
    assert.equal(productLookup.mock.callCount(), 1);

    assert.deepEqual(
        subscriptionLookup.mock.calls[0].arguments,
        [USER_ID, [accessibleSub, inaccessibleSub]]
    );

    assert.deepEqual(
        productLookup.mock.calls[0].arguments,
        [USER_ID, [accessibleProduct, inaccessibleProduct]]
    );

    assert.equal(notifications[0].canNavigate, undefined);
});

test('listNotifications skips entity lookups when no related entities exist', async (t) => {
    const subscriptionRepository = require('../../src/repositories/subscription.repository');
    const productRepository = require('../../src/repositories/product.repository');

    const subscriptionLookup = t.mock.method(
        subscriptionRepository,
        'findAccessibleSubscriptionIds',
        async () => []
    );

    const productLookup = t.mock.method(
        productRepository,
        'findAccessibleProductIds',
        async () => []
    );

    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => [
            { relatedEntityType: null, relatedEntityId: null }
        ]);

    const result = await notificationService.listNotifications(USER_ID);

    assert.equal(result[0].canNavigate, false);
    assert.equal(subscriptionLookup.mock.callCount(), 0);
    assert.equal(productLookup.mock.callCount(), 0);

    mockNotificationRepository.findUserNotifications =
        t.mock.fn(async () => []);

    assert.deepEqual(
        await notificationService.listNotifications(USER_ID),
        []
    );

    assert.equal(subscriptionLookup.mock.callCount(), 0);
    assert.equal(productLookup.mock.callCount(), 0);
});
