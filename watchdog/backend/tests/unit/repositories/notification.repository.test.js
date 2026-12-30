
const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const modelPath = require.resolve(
    '../../../src/models/notification.model'
);

const repositoryPath = require.resolve(
    '../../../src/repositories/notification.repository'
);

const originalModelCache = require.cache[modelPath];
const originalRepositoryCache = require.cache[repositoryPath];

const mockNotification = {};

require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: mockNotification,
};

delete require.cache[repositoryPath];

const repository = require(repositoryPath);

beforeEach(() => {
    for (const key of Object.keys(mockNotification)) {
        delete mockNotification[key];
    }
});

after(() => {
    if (originalModelCache) {
        require.cache[modelPath] = originalModelCache;
    } else {
        delete require.cache[modelPath];
    }

    if (originalRepositoryCache) {
        require.cache[repositoryPath] = originalRepositoryCache;
    } else {
        delete require.cache[repositoryPath];
    }
});

const NOTIFICATION_ID = '507f1f77bcf86cd799439011';
const USER_ID = '507f1f77bcf86cd799439012';

const notificationData = {
    userId: USER_ID,
    type: 'SubscriptionBilling',
    title: 'Upcoming payment',
    message: 'Your subscription payment is approaching',
    dedupKey: 'subscription-billing-test',
};

test('createNotification creates and returns a notification', async (t) => {
    const notification = {
        _id: NOTIFICATION_ID,
        ...notificationData,
    };

    mockNotification.create = t.mock.fn(
        async () => notification
    );

    const result = await repository.createNotification(
        notificationData
    );

    assert.equal(mockNotification.create.mock.callCount(), 1);

    assert.deepEqual(
        mockNotification.create.mock.calls[0].arguments,
        [notificationData]
    );

    assert.equal(result, notification);
});

test('createNotification supports notifications without dedupKey', async (t) => {
    const { dedupKey, ...data } = notificationData;

    const notification = {
        _id: NOTIFICATION_ID,
        ...data,
    };

    mockNotification.create = t.mock.fn(
        async () => notification
    );

    const result = await repository.createNotification(data);

    assert.deepEqual(
        mockNotification.create.mock.calls[0].arguments,
        [data]
    );

    assert.equal(result, notification);
});

test('createNotification returns null for duplicate dedupKey', async (t) => {
    const error = Object.assign(
        new Error('Duplicate key'),
        {
            code: 11000,
            keyPattern: { dedupKey: 1 },
        }
    );

    mockNotification.create = t.mock.fn(async () => {
        throw error;
    });

    assert.equal(
        await repository.createNotification(notificationData),
        null
    );

    assert.equal(mockNotification.create.mock.callCount(), 1);
});

const creationErrorCases = [
    {
        name: 'duplicate key on another field',
        properties: {
            code: 11000,
            keyPattern: { _id: 1 },
        },
    },
    {
        name: 'duplicate key without keyPattern',
        properties: {
            code: 11000,
        },
    },
    {
        name: 'validation error',
        properties: {
            name: 'ValidationError',
        },
    },
    {
        name: 'unrelated database error',
        properties: {
            code: 12345,
            keyPattern: { dedupKey: 1 },
        },
    },
    {
        name: 'generic database error',
        properties: {},
    },
];

for (const { name, properties } of creationErrorCases) {
    test(`createNotification propagates ${name}`, async (t) => {
        const error = Object.assign(
            new Error(name),
            properties
        );

        mockNotification.create = t.mock.fn(async () => {
            throw error;
        });

        await assert.rejects(
            () => repository.createNotification(notificationData),
            receivedError => receivedError === error
        );
    });
}

test('findUserNotifications filters by user and sorts newest first', async (t) => {
    const notifications = [
        {
            _id: NOTIFICATION_ID,
            ...notificationData,
        },
    ];

    const sort = t.mock.fn(async () => notifications);

    mockNotification.find = t.mock.fn(() => ({ sort }));

    const result = await repository.findUserNotifications(
        USER_ID
    );

    assert.equal(mockNotification.find.mock.callCount(), 1);

    assert.deepEqual(
        mockNotification.find.mock.calls[0].arguments,
        [{ userId: USER_ID }]
    );

    assert.equal(sort.mock.callCount(), 1);

    assert.deepEqual(
        sort.mock.calls[0].arguments,
        [{ createdAt: -1 }]
    );

    assert.equal(result, notifications);
});

test('findUserNotifications returns an empty array', async (t) => {
    mockNotification.find = t.mock.fn(() => ({
        sort: async () => [],
    }));

    assert.deepEqual(
        await repository.findUserNotifications(USER_ID),
        []
    );
});

test('findNotificationById returns the matching notification', async (t) => {
    const notification = {
        _id: NOTIFICATION_ID,
        ...notificationData,
    };

    mockNotification.findById = t.mock.fn(
        async () => notification
    );

    const result = await repository.findNotificationById(
        NOTIFICATION_ID
    );

    assert.equal(mockNotification.findById.mock.callCount(), 1);

    assert.deepEqual(
        mockNotification.findById.mock.calls[0].arguments,
        [NOTIFICATION_ID]
    );

    assert.equal(result, notification);
});

test('findNotificationById returns null when notification does not exist', async (t) => {
    mockNotification.findById = t.mock.fn(async () => null);

    assert.equal(
        await repository.findNotificationById(NOTIFICATION_ID),
        null
    );
});

test('markNotificationRead marks an owned notification and returns it', async (t) => {
    const updatedNotification = {
        _id: NOTIFICATION_ID,
        userId: USER_ID,
        isRead: true,
    };

    mockNotification.findOneAndUpdate = t.mock.fn(
        async () => updatedNotification
    );

    const result = await repository.markNotificationRead(
        NOTIFICATION_ID,
        USER_ID
    );

    assert.deepEqual(
        mockNotification.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: NOTIFICATION_ID,
                userId: USER_ID,
            },
            { $set: { isRead: true } },
            {
                new: true,
                runValidators: true,
            },
        ]
    );
    assert.equal(result, updatedNotification);
});

test('markNotificationRead returns null for missing or unowned notifications', async (t) => {
    mockNotification.findOneAndUpdate = t.mock.fn(async () => null);

    assert.equal(
        await repository.markNotificationRead(
            NOTIFICATION_ID,
            USER_ID
        ),
        null
    );
});

test('deleteNotificationById filters by notification and user IDs', async (t) => {
    mockNotification.findOneAndDelete = t.mock.fn(
        async () => ({ _id: NOTIFICATION_ID })
    );

    const result = await repository.deleteNotificationById(
        NOTIFICATION_ID,
        USER_ID
    );

    assert.equal(
        mockNotification.findOneAndDelete.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockNotification.findOneAndDelete.mock.calls[0].arguments,
        [{
            _id: NOTIFICATION_ID,
            userId: USER_ID,
        }]
    );

    assert.equal(result, true);
});

test('deleteNotificationById returns false when no matching notification exists', async (t) => {
    mockNotification.findOneAndDelete = t.mock.fn(
        async () => null
    );

    assert.equal(
        await repository.deleteNotificationById(
            NOTIFICATION_ID,
            USER_ID
        ),
        false
    );
});

test('deleteAllUserNotifications returns the deleted count', async (t) => {
    mockNotification.find = t.mock.fn(async () => []);
    mockNotification.deleteMany = t.mock.fn(async () => ({
        acknowledged: true,
        deletedCount: 3,
    }));

    const result = await repository.deleteAllUserNotifications(
        USER_ID
    );

    assert.equal(mockNotification.deleteMany.mock.callCount(), 1);

    assert.deepEqual(
        mockNotification.deleteMany.mock.calls[0].arguments,
        [{
            userId: USER_ID,
            $or: [
                { schedulerTracked: { $ne: true } },
                { _id: { $in: [] } }
            ]
        }]
    );

    assert.equal(result, 3);
});

test('deleteAllUserNotifications returns zero when no notifications exist', async (t) => {
    mockNotification.find = t.mock.fn(async () => []);
    mockNotification.deleteMany = t.mock.fn(async () => ({
        acknowledged: true,
        deletedCount: 0,
    }));

    assert.equal(
        await repository.deleteAllUserNotifications(USER_ID),
        0
    );
});

test('markNotificationEmailSent updates emailSent and returns undefined', async (t) => {
    mockNotification.updateOne = t.mock.fn(async () => ({
        acknowledged: true,
        matchedCount: 1,
        modifiedCount: 1,
    }));

    const result = await repository.markNotificationEmailSent(
        NOTIFICATION_ID
    );

    assert.equal(mockNotification.updateOne.mock.callCount(), 1);

    assert.deepEqual(
        mockNotification.updateOne.mock.calls[0].arguments,
        [
            { _id: NOTIFICATION_ID },
            { $set: { emailSent: true } },
        ]
    );

    assert.equal(result, undefined);
});

test('markNotificationEmailSent returns undefined when notification does not exist', async (t) => {
    mockNotification.updateOne = t.mock.fn(async () => ({
        acknowledged: true,
        matchedCount: 0,
        modifiedCount: 0,
    }));

    assert.equal(
        await repository.markNotificationEmailSent(NOTIFICATION_ID),
        undefined
    );
});

const errorCases = [
    {
        method: 'findNotificationById',
        modelMethod: 'findById',
        args: [NOTIFICATION_ID],
    },
    {
        method: 'markNotificationRead',
        modelMethod: 'findOneAndUpdate',
        args: [NOTIFICATION_ID, USER_ID],
    },
    {
        method: 'deleteNotificationById',
        modelMethod: 'findOneAndDelete',
        args: [NOTIFICATION_ID, USER_ID],
    },
    {
        method: 'deleteAllUserNotifications',
        modelMethod: 'deleteMany',
        args: [USER_ID],
    },
    {
        method: 'markNotificationEmailSent',
        modelMethod: 'updateOne',
        args: [NOTIFICATION_ID],
    },
];

for (const { method, modelMethod, args } of errorCases) {
    test(`${method} propagates database errors`, async (t) => {
        if (method === 'deleteAllUserNotifications') {
            mockNotification.find = t.mock.fn(async () => []);
        }
        const error = new Error('Database error');

        mockNotification[modelMethod] = t.mock.fn(async () => {
            throw error;
        });

        await assert.rejects(
            () => repository[method](...args),
            receivedError => receivedError === error
        );
    });
}

test('findUserNotifications propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockNotification.find = t.mock.fn(() => ({
        sort: t.mock.fn(async () => {
            throw error;
        }),
    }));

    await assert.rejects(
        () => repository.findUserNotifications(USER_ID),
        receivedError => receivedError === error
    );
});
