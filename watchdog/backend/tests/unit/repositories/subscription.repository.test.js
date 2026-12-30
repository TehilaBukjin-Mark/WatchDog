const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const modelPath = require.resolve(
    '../../../src/models/subscription.model'
);

const repositoryPath = require.resolve(
    '../../../src/repositories/subscription.repository'
);

const originalModel = require.cache[modelPath];
const originalRepository = require.cache[repositoryPath];

const mockSubscription = {};

require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: mockSubscription,
};

delete require.cache[repositoryPath];

const repository = require(repositoryPath);

beforeEach(() => {
    for (const key of Object.keys(mockSubscription)) {
        delete mockSubscription[key];
    }
});

after(() => {
    delete require.cache[modelPath];
    delete require.cache[repositoryPath];

    if (originalModel) {
        require.cache[modelPath] = originalModel;
    }

    if (originalRepository) {
        require.cache[repositoryPath] = originalRepository;
    }
});



test('createSubscription passes subscription data to the model', async (t) => {
    const data = {
        name: 'Netflix',
        price: 49.9,
        currency: 'ILS',
    };

    const createdSubscription = {
        _id: 'subscription-1',
        ...data,
    };

    mockSubscription.create = t.mock.fn(
        async () => createdSubscription
    );

    const result = await repository.createSubscription(data);

    assert.equal(mockSubscription.create.mock.callCount(), 1);

    assert.deepEqual(
        mockSubscription.create.mock.calls[0].arguments,
        [data]
    );

    assert.deepEqual(result, createdSubscription);
});

test('createSubscription propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.create = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.createSubscription({}),
        (receivedError) => receivedError === error
    );
});

test('createSubscription does not modify the input data', async (t) => {
    const data = Object.freeze({
        name: 'Netflix',
        price: 49.9,
        currency: 'ILS',
    });

    mockSubscription.create = t.mock.fn(async () => data);

    await repository.createSubscription(data);

    assert.strictEqual(
        mockSubscription.create.mock.calls[0].arguments[0],
        data
    );
});


test('findSubscriptionById returns a populated subscription', async (t) => {
    const subscriptionId = 'subscription-1';
    const subscription = {
        _id: subscriptionId,
        name: 'Netflix',
    };

    const populate = t.mock.fn(async () => subscription);

    mockSubscription.findById = t.mock.fn(() => ({
        populate,
    }));

    const result = await repository.findSubscriptionById(subscriptionId);

    assert.equal(mockSubscription.findById.mock.callCount(), 1);

    assert.deepEqual(
        mockSubscription.findById.mock.calls[0].arguments,
        [subscriptionId]
    );

    assert.equal(populate.mock.callCount(), 1);

    assert.deepEqual(
        populate.mock.calls[0].arguments,
        ['participants.userId', 'name email']
    );

    assert.deepEqual(result, subscription);
});

test('findSubscriptionById returns null when subscription does not exist', async (t) => {
    mockSubscription.findById = t.mock.fn(() => ({
        populate: async () => null,
    }));

    const result = await repository.findSubscriptionById('missing-id');

    assert.equal(result, null);
});

test('findSubscriptionById propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.findById = t.mock.fn(() => ({
        populate: async () => {
            throw error;
        },
    }));

    await assert.rejects(
        () => repository.findSubscriptionById('subscription-1'),
        (receivedError) => receivedError === error
    );
});


test('findUserSubscriptions queries owned and accepted subscriptions', async (t) => {
    const userId = 'user-1';

    const subscriptions = [
        { _id: 'subscription-1' },
        { _id: 'subscription-2' },
    ];

    const sort = t.mock.fn(async () => subscriptions);

    const populate = t.mock.fn(() => ({
        sort,
    }));

    mockSubscription.find = t.mock.fn(() => ({
        populate,
    }));

    const result = await repository.findUserSubscriptions(userId);

    assert.equal(mockSubscription.find.mock.callCount(), 1);

    assert.deepEqual(
        mockSubscription.find.mock.calls[0].arguments,
        [
            {
                hiddenForUserIds: { $ne: userId },
                $or: [
                    { ownerUserId: userId },
                    {
                        participants: {
                            $elemMatch: {
                                userId,
                                invitationStatus: 'Accepted',
                            },
                        },
                    },
                ],
            },
        ]
    );

    assert.equal(populate.mock.callCount(), 1);

    assert.deepEqual(
        populate.mock.calls[0].arguments,
        ['participants.userId', 'name email']
    );

    assert.equal(sort.mock.callCount(), 1);

    assert.deepEqual(
        sort.mock.calls[0].arguments,
        [{ nextBillingDate: 1 }]
    );

    assert.deepEqual(result, subscriptions);
});

test('findUserSubscriptions returns an empty array when no subscriptions exist', async (t) => {
    mockSubscription.find = t.mock.fn(() => ({
        populate: () => ({
            sort: async () => [],
        }),
    }));

    const result = await repository.findUserSubscriptions('user-1');

    assert.deepEqual(result, []);
});

test('findUserSubscriptions propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.find = t.mock.fn(() => ({
        populate: () => ({
            sort: async () => {
                throw error;
            },
        }),
    }));

    await assert.rejects(
        () => repository.findUserSubscriptions('user-1'),
        (receivedError) => receivedError === error
    );
});
test('deleteSubscriptionById returns true when subscription is deleted', async (t) => {
    const subscriptionId = 'subscription-1';

    mockSubscription.findByIdAndDelete = t.mock.fn(
        async () => ({ _id: subscriptionId })
    );

    const result = await repository.deleteSubscriptionById(
        subscriptionId
    );

    assert.equal(
        mockSubscription.findByIdAndDelete.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.findByIdAndDelete.mock.calls[0].arguments,
        [subscriptionId]
    );

    assert.strictEqual(result, true);
});

test('deleteSubscriptionById returns false when subscription does not exist', async (t) => {
    mockSubscription.findByIdAndDelete = t.mock.fn(
        async () => null
    );

    const result = await repository.deleteSubscriptionById(
        'missing-id'
    );

    assert.strictEqual(result, false);
});

test('deleteSubscriptionById propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.findByIdAndDelete = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.deleteSubscriptionById('subscription-1'),
        (receivedError) => receivedError === error
    );
});

test('updateSubscriptionById returns null when subscription does not exist', async (t) => {
    mockSubscription.findByIdAndUpdate = t.mock.fn(
        async () => null
    );

    const result = await repository.updateSubscriptionById(
        'missing-id',
        { price: 50 }
    );

    assert.equal(result, null);
});

test('updateSubscriptionById propagates validation errors', async (t) => {
    const error = new Error('Validation failed');
    error.name = 'ValidationError';

    mockSubscription.findByIdAndUpdate = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.updateSubscriptionById(
            'subscription-1',
            { price: -10 }
        ),
        (receivedError) => receivedError === error
    );
});

test('updateSubscriptionById updates fields and enables validators', async (t) => {
    const subscriptionId = 'subscription-1';

    const updateData = {
        name: 'Netflix Premium',
        price: 69.9,
    };

    const updatedSubscription = {
        _id: subscriptionId,
        ...updateData,
    };

    mockSubscription.findByIdAndUpdate = t.mock.fn(
        async () => updatedSubscription
    );

    const result = await repository.updateSubscriptionById(
        subscriptionId,
        updateData
    );

    assert.equal(
        mockSubscription.findByIdAndUpdate.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.findByIdAndUpdate.mock.calls[0].arguments,
        [
            subscriptionId,
            { $set: updateData },
            { new: true, runValidators: true },
        ]
    );

    assert.deepEqual(result, updatedSubscription);
});


test('addParticipants appends participants atomically and populates users', async (t) => {
    const subscriptionId = 'subscription-1';

    const newParticipants = [
        {
            userId: null,
            email: 'user@example.com',
            invitationStatus: 'Pending',
            paymentStatus: 'Unpaid',
            paidAt: null,
        },
        {
            userId: 'user-1',
            email: 'registered@example.com',
            invitationStatus: 'Pending',
            paymentStatus: 'Unpaid',
            paidAt: null,
        },
    ];

    const updatedSubscription = {
        _id: subscriptionId,
        participants: newParticipants,
    };

    const populate = t.mock.fn(async () => updatedSubscription);

    mockSubscription.findOneAndUpdate = t.mock.fn(() => ({
        populate,
    }));

    const result = await repository.addParticipants(
        subscriptionId,
        newParticipants
    );

    assert.equal(
        mockSubscription.findOneAndUpdate.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: subscriptionId,
                status: { $ne: 'Canceled' },
                'participants.email': {
                    $nin: ['user@example.com', 'registered@example.com'],
                },
                'participants.userId': {
                    $nin: ['user-1'],
                },
            },
            {
                $push: {
                    participants: {
                        $each: newParticipants,
                    },
                },
            },
            { new: true, runValidators: true },
        ]
    );

    assert.equal(populate.mock.callCount(), 1);

    assert.deepEqual(
        populate.mock.calls[0].arguments,
        ['participants.userId', 'name email']
    );

    assert.deepEqual(result, updatedSubscription);
});

test('addParticipants returns null when subscription does not exist', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(() => ({
        populate: async () => null,
    }));

    const result = await repository.addParticipants(
        'missing-id',
        [{ email: 'user@example.com' }]
    );

    assert.equal(result, null);
});

test('addParticipants propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.findOneAndUpdate = t.mock.fn(() => ({
        populate: async () => {
            throw error;
        },
    }));

    await assert.rejects(
        () => repository.addParticipants(
            'subscription-1',
            [{ email: 'user@example.com' }]
        ),
        (receivedError) => receivedError === error
    );
});

test('updateParticipant updates a participant by userId', async (t) => {
    const paidAt = new Date('2026-12-07T10:00:00Z');

    const updatedSubscription = {
        _id: 'subscription-1',
    };

    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => updatedSubscription
    );

    const result = await repository.updateParticipant(
        'subscription-1',
        { userId: 'user-1' },
        {
            paymentStatus: 'Paid',
            paidAt,
        }
    );

    assert.equal(
        mockSubscription.findOneAndUpdate.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: 'subscription-1',
                'participants.1': { $exists: true },
                participants: {
                    $elemMatch: { userId: 'user-1' },
                },
            },
            {
                $set: {
                    'participants.$.paymentStatus': 'Paid',
                    'participants.$.paidAt': paidAt,
                },
            },
            { new: true, runValidators: true },
        ]
    );

    assert.deepEqual(result, updatedSubscription);
});

test('updateParticipant normalizes email before matching', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => ({ _id: 'subscription-1' })
    );

    await repository.updateParticipant(
        'subscription-1',
        { email: '  USER@Example.com  ' },
        { invitationStatus: 'Accepted' }
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: 'subscription-1',
                participants: {
                    $elemMatch: {
                        email: 'user@example.com',
                    },
                },
            },
            {
                $set: {
                    'participants.$.invitationStatus': 'Accepted',
                },
            },
            { new: true, runValidators: true },
        ]
    );
});

test('updateParticipant ignores unsupported fields', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => ({ _id: 'subscription-1' })
    );

    await repository.updateParticipant(
        'subscription-1',
        { userId: 'user-1' },
        {
            paymentStatus: 'Unpaid',
            paidAt: null,
            invitationStatus: undefined,
            email: 'other@example.com',
            userId: 'other-user',
            price: 100,
        }
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments[1],
        {
            $set: {
                'participants.$.paymentStatus': 'Unpaid',
                'participants.$.paidAt': null,
            },
        }
    );
});

test('updateParticipant returns null when participant does not exist', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => null
    );

    const result = await repository.updateParticipant(
        'subscription-1',
        { userId: 'missing-user' },
        { paymentStatus: 'Paid' }
    );

    assert.equal(result, null);
});

test('updateParticipant rejects a missing identifier', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn();

    await assert.rejects(
        () => repository.updateParticipant(
            'subscription-1',
            {},
            { paymentStatus: 'Paid' }
        ),
        TypeError
    );

    assert.equal(
        mockSubscription.findOneAndUpdate.mock.callCount(),
        0
    );
});

test('updateParticipant returns existing document for empty update', async (t) => {
    const subscription = { _id: 'subscription-1' };

    mockSubscription.findOne = t.mock.fn(
        async () => subscription
    );

    mockSubscription.findOneAndUpdate = t.mock.fn();

    const result = await repository.updateParticipant(
        'subscription-1',
        { userId: 'user-1' },
        {}
    );

    assert.deepEqual(
        mockSubscription.findOne.mock.calls[0].arguments,
        [
            {
                _id: 'subscription-1',
                participants: {
                    $elemMatch: { userId: 'user-1' },
                },
            },
        ]
    );

    assert.equal(
        mockSubscription.findOneAndUpdate.mock.callCount(),
        0
    );

    assert.deepEqual(result, subscription);
});

test('updateParticipant prioritizes userId when both identifiers exist', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => ({ _id: 'subscription-1' })
    );

    await repository.updateParticipant(
        'subscription-1',
        {
            userId: 'user-1',
            email: 'user@example.com',
        },
        { paymentStatus: 'Paid' }
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments[0],
        {
            _id: 'subscription-1',
            'participants.1': { $exists: true },
            participants: {
                $elemMatch: { userId: 'user-1' },
            },
        }
    );
});

test('updateParticipant propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.findOneAndUpdate = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.updateParticipant(
            'subscription-1',
            { userId: 'user-1' },
            { paymentStatus: 'Paid' }
        ),
        (receivedError) => receivedError === error
    );
});

test('removeParticipant removes participant by userId', async (t) => {
    const subscription = { _id: 'subscription-1' };

    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => subscription
    );

    const result = await repository.removeParticipant(
        'subscription-1',
        { userId: 'user-1' }
    );

    assert.equal(
        mockSubscription.findOneAndUpdate.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: 'subscription-1',
                participants: {
                    $elemMatch: { userId: 'user-1' },
                },
            },
            {
                $pull: {
                    participants: { userId: 'user-1' },
                },
            },
            { new: true, runValidators: true },
        ]
    );

    assert.deepEqual(result, subscription);
});

test('removeParticipant normalizes email before removal', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => ({ _id: 'subscription-1' })
    );

    await repository.removeParticipant(
        'subscription-1',
        { email: '  USER@Example.com  ' }
    );

    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: 'subscription-1',
                participants: {
                    $elemMatch: {
                        email: 'user@example.com',
                    },
                },
            },
            {
                $pull: {
                    participants: {
                        email: 'user@example.com',
                    },
                },
            },
            { new: true, runValidators: true },
        ]
    );
});

test('removeParticipant returns null when no match exists', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(
        async () => null
    );

    const result = await repository.removeParticipant(
        'subscription-1',
        { userId: 'missing-user' }
    );

    assert.equal(result, null);
});

test('removeParticipant rejects a missing identifier', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn();

    await assert.rejects(
        () => repository.removeParticipant(
            'subscription-1',
            {}
        ),
        TypeError
    );

    assert.equal(
        mockSubscription.findOneAndUpdate.mock.callCount(),
        0
    );
});

test('removeParticipant propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.findOneAndUpdate = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.removeParticipant(
            'subscription-1',
            { userId: 'user-1' }
        ),
        (receivedError) => receivedError === error
    );
});

test('linkPendingInvitationsByEmail links only unlinked matching participants', async (t) => {
    mockSubscription.updateMany = t.mock.fn(async () => ({
        matchedCount: 5,
        modifiedCount: 3,
    }));

    const result = await repository.linkPendingInvitationsByEmail(
        '  USER@Example.com  ',
        'new-user-1'
    );

    assert.equal(
        mockSubscription.updateMany.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.updateMany.mock.calls[0].arguments,
        [
            {
                participants: {
                    $elemMatch: {
                        email: 'user@example.com',
                        userId: null,
                    },
                },
            },
            {
                $set: {
                    'participants.$[elem].userId': 'new-user-1',
                },
            },
            {
                arrayFilters: [
                    {
                        'elem.email': 'user@example.com',
                        'elem.userId': null,
                    },
                ],
                runValidators: true,
            },
        ]
    );

    assert.strictEqual(result, 3);
});

test('linkPendingInvitationsByEmail returns zero when no subscriptions are modified', async (t) => {
    mockSubscription.updateMany = t.mock.fn(async () => ({
        matchedCount: 0,
        modifiedCount: 0,
    }));

    const result = await repository.linkPendingInvitationsByEmail(
        'user@example.com',
        'new-user-1'
    );

    assert.strictEqual(result, 0);
});

test('linkPendingInvitationsByEmail propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.updateMany = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.linkPendingInvitationsByEmail(
            'user@example.com',
            'new-user-1'
        ),
        (receivedError) => receivedError === error
    );
});

test('resetAllParticipantsPayments resets only payment fields for all participants', async (t) => {
    const subscription = { _id: 'subscription-1' };

    mockSubscription.findByIdAndUpdate = t.mock.fn(
        async () => subscription
    );

    const result = await repository.resetAllParticipantsPayments(
        'subscription-1'
    );

    assert.equal(
        mockSubscription.findByIdAndUpdate.mock.callCount(),
        1
    );

    assert.deepEqual(
        mockSubscription.findByIdAndUpdate.mock.calls[0].arguments,
        [
            'subscription-1',
            {
                $set: {
                    'participants.$[].paymentStatus': 'Unpaid',
                    'participants.$[].paidAt': null,
                },
            },
            { new: true, runValidators: true },
        ]
    );

    assert.deepEqual(result, subscription);
});

test('resetAllParticipantsPayments returns null when subscription does not exist', async (t) => {
    mockSubscription.findByIdAndUpdate = t.mock.fn(
        async () => null
    );

    const result = await repository.resetAllParticipantsPayments(
        'missing-id'
    );

    assert.equal(result, null);
});

test('resetAllParticipantsPayments propagates database errors', async (t) => {
    const error = new Error('Database error');

    mockSubscription.findByIdAndUpdate = t.mock.fn(async () => {
        throw error;
    });

    await assert.rejects(
        () => repository.resetAllParticipantsPayments(
            'subscription-1'
        ),
        (receivedError) => receivedError === error
    );
});


const schedulerStartDate = new Date('2030-02-01T00:00:00Z');
const schedulerEndDate = new Date('2030-02-07T00:00:00Z');

const schedulerQueryCases = [
    {
        method: 'findSubscriptionsBillingBetween',
        args: [schedulerStartDate, schedulerEndDate],
        filter: {
            status: { $in: ['Active', 'Introductory'] },
            nextBillingDate: {
                $gte: schedulerStartDate,
                $lte: schedulerEndDate,
            },
        },
    },
    {
        method: 'findSubscriptionsBillingBetween',
        args: [schedulerStartDate, schedulerEndDate, { includeDerivedSchedules: true }],
        filter: {
            status: { $in: ['Active', 'Introductory'] },
            $or: [
                { nextBillingDate: { $gte: schedulerStartDate, $lte: schedulerEndDate } },
                { frequency: 'yearly', installmentsCount: { $gt: 1 }, originalBillingDate: { $lte: schedulerEndDate } },
                { 'offer.type': 'introductoryPrice', originalBillingDate: { $lte: schedulerEndDate } },
                { offer: null, 'lastCompletedOffer.type': 'introductoryPrice', originalBillingDate: { $lte: schedulerEndDate } },
            ],
        },
    },
    {
        method: 'findSubscriptionsDueForRollover',
        args: [schedulerEndDate],
        filter: {
            status: { $in: ['Active', 'Introductory'] },
            nextBillingDate: { $lte: schedulerEndDate },
        },
    },
    {
        method: 'findSubscriptionsOfferEndingBetween',
        args: [schedulerStartDate, schedulerEndDate],
        filter: {
            status: { $in: ['Trial', 'Introductory'] },
            'offer.endDate': {
                $gte: schedulerStartDate,
                $lte: schedulerEndDate,
            },
        },
    },
    {
        method: 'findExpiredOffersToTransition',
        args: [schedulerEndDate],
        filter: {
            status: { $in: ['Trial', 'Introductory'] },
            'offer.endDate': { $lte: schedulerEndDate },
        },
    },
];

for (const { method, args, filter } of schedulerQueryCases) {
    test(`${method} queries matching subscriptions`, async (t) => {
        const subscriptions = [
            { _id: 'subscription-1' },
            { _id: 'subscription-2' },
        ];

        mockSubscription.find = t.mock.fn(
            async () => subscriptions
        );

        const result = await repository[method](...args);

        assert.equal(
            mockSubscription.find.mock.callCount(),
            1
        );

        assert.deepEqual(
            mockSubscription.find.mock.calls[0].arguments,
            [filter]
        );

        assert.deepEqual(result, subscriptions);
    });

    test(`${method} returns an empty array when no matches exist`, async (t) => {
        mockSubscription.find = t.mock.fn(async () => []);

        const result = await repository[method](...args);

        assert.deepEqual(result, []);
    });

    test(`${method} propagates database errors`, async (t) => {
        const error = new Error('Database error');

        mockSubscription.find = t.mock.fn(async () => {
            throw error;
        });

        await assert.rejects(
            () => repository[method](...args),
            (receivedError) => receivedError === error
        );
    });
}

test('findPendingInvitationsByUserId filters pending invitations for the requested user', async (t) => {
    const subscriptions = [
        { _id: 'subscription-1', name: 'Netflix', participants: [] },
    ];

    const lean = t.mock.fn(async () => subscriptions);
    const select = t.mock.fn(() => ({ lean }));

    mockSubscription.find = t.mock.fn(() => ({ select }));

    const result = await repository.findPendingInvitationsByUserId('user-1');

    assert.equal(mockSubscription.find.mock.callCount(), 1);

    assert.deepEqual(mockSubscription.find.mock.calls[0].arguments, [
        {
            status: { $ne: 'Canceled' },
            participants: {
                $elemMatch: {
                    userId: 'user-1',
                    invitationStatus: 'Pending',
                },
            },
        },
    ]);

    assert.deepEqual(select.mock.calls[0].arguments, [
        '_id name price currency status offer participants',
    ]);

    assert.equal(lean.mock.callCount(), 1);
    assert.deepEqual(result, subscriptions);
});

test('findPendingInvitationsByUserId propagates database errors', async (t) => {
    const error = new Error('Database unavailable');

    mockSubscription.find = t.mock.fn(() => ({
        select: () => ({
            lean: async () => {
                throw error;
            },
        }),
    }));

    await assert.rejects(
        () => repository.findPendingInvitationsByUserId('user-1'),
        (receivedError) => receivedError === error
    );
});

test('updateParticipant atomically matches the expected invitation status when supplied', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(async () => null);
    const result = await repository.updateParticipant(
        'subscription-1',
        { userId: 'user-1', expectedInvitationStatus: 'Pending' },
        { invitationStatus: 'Accepted' }
    );
    assert.equal(result, null);
    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            {
                _id: 'subscription-1',
                participants: {
                    $elemMatch: { userId: 'user-1', invitationStatus: 'Pending' },
                },
            },
            { $set: { 'participants.$.invitationStatus': 'Accepted' } },
            { new: true, runValidators: true },
        ]
    );
});

test('removeParticipant atomically matches and pulls only the expected Pending entry', async (t) => {
    mockSubscription.findOneAndUpdate = t.mock.fn(async () => null);
    const result = await repository.removeParticipant(
        'subscription-1',
        { userId: 'user-1', expectedInvitationStatus: 'Pending' }
    );
    assert.equal(result, null);
    const expectedMatch = { userId: 'user-1', invitationStatus: 'Pending' };
    assert.deepEqual(
        mockSubscription.findOneAndUpdate.mock.calls[0].arguments,
        [
            { _id: 'subscription-1', participants: { $elemMatch: expectedMatch } },
            { $pull: { participants: expectedMatch } },
            { new: true, runValidators: true },
        ]
    );
});
