const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const repo = require('../../../src/repositories/subscription.repository');
const userRepo = require('../../../src/repositories/user.repository');

const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;

let owner, member, other;

const id = () => new mongoose.Types.ObjectId().toString();

const participant = (user, status = 'Accepted') => ({
    userId: user._id,
    email: user.email,
    invitationStatus: status,
    paymentStatus: 'Unpaid',
    paidAt: null,
});

const pending = email => ({
    userId: null,
    email,
    invitationStatus: 'Pending',
    paymentStatus: 'Unpaid',
    paidAt: null,
});

const create = overrides => repo.createSubscription({
    ownerUserId: owner._id,
    name: 'Test subscription',
    category: 'Other',
    icon: null,
    price: 50,
    currency: 'ILS',
    frequency: 'monthly',
    installmentsCount: 1,
    originalBillingDate: new Date('2030-01-01Z'),
    nextBillingDate: new Date('2030-02-01Z'),
    status: 'Active',
    offer: null,
    participants: [],
    ...overrides,
});

const read = doc => Subscription.findById(doc._id).lean();

// Database setup

before(async () => {
    const uri = process.env.WATCHDOG_TEST_MONGO_URI;

    assert.ok(
        uri,
        'Set WATCHDOG_TEST_MONGO_URI to a dedicated local test MongoDB'
    );

    assert.match(
        uri,
        /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/,
        'Only a local standalone MongoDB URI without database or options is allowed'
    );

    assert.equal(mongoose.connection.readyState, 0);

    await mongoose.connect(uri, {
        dbName,
        serverSelectionTimeoutMS: 5000,
    });

    assert.equal(mongoose.connection.name, dbName);

    await Promise.all([User.init(), Subscription.init()]);

    [owner, member, other] = await User.create(
        ['owner', 'member', 'other'].map(name => ({
            name,
            email: `${name}@example.test`,
            passwordHash: '$2b$10$' + 'a'.repeat(53),
            emailNotificationsEnabled: true,
        }))
    );
});

after(async () => {
    try {
        if (
            mongoose.connection.readyState === 1 &&
            mongoose.connection.name === dbName
        ) {
            await mongoose.connection.dropDatabase();
        }
    } finally {
        await mongoose.disconnect();
    }
});

// Issue 2.2 - Subscription Repository Integration Tests

test('create and find: persistence, validation, populate and missing ID', async () => {
    const doc = await create({
        participants: [participant(member)],
    });

    assert.equal((await read(doc)).price, 50);

    const found = await repo.findSubscriptionById(String(doc._id));

    assert.equal(found.participants[0].userId.name, member.name);
    assert.equal(found.participants[0].userId.email, member.email);
    assert.equal(found.participants[0].userId.passwordHash, undefined);

    assert.equal(await repo.findSubscriptionById(id()), null);

    await assert.rejects(
        () => create({ price: -1 }),
        { name: 'ValidationError' }
    );
});

test('findUserSubscriptions: owner or accepted participant, same-element match and sort', async () => {
    const target = await User.create({
        name: 'Target',
        email: 'target@example.test',
        passwordHash: '$2b$10$' + 'a'.repeat(53),
    });

    const owned = await create({
        ownerUserId: target._id,
        nextBillingDate: new Date('2030-03-01Z'),
    });

    const accepted = await create({
        participants: [participant(target)],
        nextBillingDate: new Date('2030-01-01Z'),
    });

    await create({
        participants: [
            participant(target, 'Pending'),
            participant(other),
        ],
    });

    await create({});

    const results = await repo.findUserSubscriptions(
        String(target._id)
    );

    assert.deepEqual(
        results.map(x => String(x._id)),
        [String(accepted._id), String(owned._id)]
    );

    assert.equal(
        results[0].participants[0].userId.email,
        target.email
    );

    assert.deepEqual(await repo.findUserSubscriptions(id()), []);
});

test('update and delete: persisted values, validation and missing IDs', async () => {
    const doc = await create({});
    const key = String(doc._id);

    assert.equal(
        (await repo.updateSubscriptionById(key, { price: 75 })).price,
        75
    );

    await assert.rejects(
        () => repo.updateSubscriptionById(key, { price: -1 }),
        { name: 'ValidationError' }
    );

    assert.equal((await read(doc)).price, 75);

    assert.equal(
        await repo.updateSubscriptionById(id(), { price: 10 }),
        null
    );

    assert.equal(await repo.deleteSubscriptionById(key), true);
    assert.equal(await read(doc), null);
    assert.equal(await repo.deleteSubscriptionById(key), false);
});

test('add, update and remove participants without changing other participants', async () => {
    const doc = await create({
        participants: [participant(member)],
    });

    const key = String(doc._id);

    const added = await repo.addParticipants(key, [
        participant(other),
        pending('invite@example.test'),
    ]);

    assert.equal(added.participants.length, 3);
    assert.equal(added.participants[1].userId.email, other.email);

    const paidAt = new Date('2030-01-02Z');

    await repo.updateParticipant(
        key,
        { userId: String(member._id) },
        { paymentStatus: 'Paid', paidAt }
    );

    let saved = await read(doc);

    assert.equal(saved.participants[0].paymentStatus, 'Paid');
    assert.equal(
        saved.participants[0].paidAt.getTime(),
        paidAt.getTime()
    );
    assert.equal(saved.participants[1].paymentStatus, 'Unpaid');

    await repo.updateParticipant(
        key,
        { email: ' INVITE@example.test ' },
        { invitationStatus: 'Accepted' }
    );

    assert.equal(
        (await read(doc)).participants[2].invitationStatus,
        'Accepted'
    );

    assert.equal(
        await repo.updateParticipant(
            key,
            { userId: id() },
            { paymentStatus: 'Paid' }
        ),
        null
    );

    await repo.removeParticipant(
        key,
        { email: ' INVITE@example.test ' }
    );

    await repo.removeParticipant(
        key,
        { userId: String(other._id) }
    );

    saved = await read(doc);

    assert.deepEqual(
        saved.participants.map(p => String(p.userId)),
        [String(member._id)]
    );

    assert.equal(
        await repo.removeParticipant(key, { userId: id() }),
        null
    );

    assert.equal(
        await repo.addParticipants(
            id(),
            [pending('missing@example.test')]
        ),
        null
    );
});

test('link invitations: multiple documents, same-element matching, no auto-accept', async () => {
    const email = 'new@example.test';

    const a = await create({
        participants: [pending(email)],
    });

    const b = await create({
        participants: [
            pending(email),
            pending('unrelated@example.test'),
        ],
    });

    const c = await create({
        participants: [
            { ...participant(other), email },
            pending('different@example.test'),
        ],
    });

    const newUser = await User.create({
        name: 'New',
        email,
        passwordHash: '$2b$10$' + 'a'.repeat(53),
    });

    assert.equal(
        await repo.linkPendingInvitationsByEmail(
            ' NEW@example.test ',
            String(newUser._id)
        ),
        2
    );

    for (const doc of [a, b]) {
        const p = (await read(doc)).participants[0];

        assert.equal(String(p.userId), String(newUser._id));
        assert.equal(p.invitationStatus, 'Pending');
    }

    assert.equal((await read(b)).participants[1].userId, null);

    assert.equal(
        String((await read(c)).participants[0].userId),
        String(other._id)
    );

    assert.equal((await read(c)).participants[1].userId, null);

    assert.equal(
        await repo.linkPendingInvitationsByEmail(
            email,
            String(newUser._id)
        ),
        0
    );
});

test('reset payments preserves invitation status and billing date', async () => {
    const doc = await create({
        participants: [member, other].map((user, i) => ({
            ...participant(user, i ? 'Pending' : 'Accepted'),
            paymentStatus: 'Paid',
            paidAt: new Date('2030-01-02Z'),
        })),
    });

    await repo.resetAllParticipantsPayments(String(doc._id));

    const saved = await read(doc);

    assert.deepEqual(
        saved.participants.map(p => p.paymentStatus),
        ['Unpaid', 'Unpaid']
    );

    assert.deepEqual(
        saved.participants.map(p => p.paidAt),
        [null, null]
    );

    assert.deepEqual(
        saved.participants.map(p => p.invitationStatus),
        ['Accepted', 'Pending']
    );

    assert.equal(
        saved.nextBillingDate.getTime(),
        doc.nextBillingDate.getTime()
    );

    const empty = await create({});

    assert.equal(
        (await repo.resetAllParticipantsPayments(
            String(empty._id)
        )).participants.length,
        0
    );

    assert.equal(
        await repo.resetAllParticipantsPayments(id()),
        null
    );
});
// Cross-repository integration: Issue 2.1 + Issue 2.2

test('integrates user creation with subscription ownership', async () => {
    const user = await userRepo.createUser({
        name: 'Integration Owner',
        email: ' INTEGRATION-OWNER@example.test ',
        passwordHash: '$2b$10$' + 'a'.repeat(53),
    });

    assert.equal(user.email, 'integration-owner@example.test');

    const doc = await create({
        ownerUserId: user._id,
    });

    const subscriptions = await repo.findUserSubscriptions(
        String(user._id)
    );

    assert.equal(subscriptions.length, 1);

    assert.equal(
        String(subscriptions[0]._id),
        String(doc._id)
    );

    assert.equal(
        String(subscriptions[0].ownerUserId),
        String(user._id)
    );
});

test('links pending invitations to a newly registered user', async () => {
    const email = 'integration-invite@example.test';

    const doc = await create({
        participants: [pending(email)],
    });

    const user = await userRepo.createUser({
        name: 'Invited User',
        email: ' INTEGRATION-INVITE@example.test ',
        passwordHash: '$2b$10$' + 'a'.repeat(53),
    });

    assert.equal(user.email, email);

    const modified = await repo.linkPendingInvitationsByEmail(
        user.email,
        String(user._id)
    );

    assert.equal(modified, 1);

    const saved = await read(doc);

    assert.equal(
        String(saved.participants[0].userId),
        String(user._id)
    );

    assert.equal(
        saved.participants[0].invitationStatus,
        'Pending'
    );

    assert.deepEqual(
        await repo.findUserSubscriptions(String(user._id)),
        []
    );

    await repo.updateParticipant(
        String(doc._id),
        { userId: String(user._id) },
        { invitationStatus: 'Accepted' }
    );

    const subscriptions = await repo.findUserSubscriptions(
        String(user._id)
    );

    assert.equal(subscriptions.length, 1);

    assert.equal(
        String(subscriptions[0]._id),
        String(doc._id)
    );
});

test('preserves subscription membership after user email change', async () => {
    const user = await userRepo.createUser({
        name: 'Email Change User',
        email: 'integration-old@example.test',
        passwordHash: '$2b$10$' + 'a'.repeat(53),
    });

    const doc = await create({
        participants: [participant(user)],
    });

    const updated = await userRepo.updateUserById(
        String(user._id),
        { email: ' INTEGRATION-NEW@example.test ' }
    );

    assert.equal(String(updated._id), String(user._id));

    assert.equal(
        updated.email,
        'integration-new@example.test'
    );

    const subscriptions = await repo.findUserSubscriptions(
        String(user._id)
    );

    assert.equal(subscriptions.length, 1);

    assert.equal(
        String(subscriptions[0]._id),
        String(doc._id)
    );

    const found = await repo.findSubscriptionById(
        String(doc._id)
    );

    const populatedUser = found.participants[0].userId;

    assert.equal(
        String(populatedUser._id),
        String(user._id)
    );

    assert.equal(populatedUser.email, updated.email);

    for (const field of [
        'passwordHash',
        'resetPasswordToken',
        'resetPasswordExpires',
        'emailVerificationToken',
        'emailVerificationExpires',
    ]) {
        assert.equal(populatedUser[field], undefined);
    }
});

// Issue 2.3 - Scheduler Repository Integration Tests

const schedulerStart = new Date('2040-06-10T00:00:00Z');
const schedulerEnd = new Date('2040-06-20T00:00:00Z');

const schedulerDates = {
    before: new Date(schedulerStart.getTime() - 1),
    start: schedulerStart,
    inside: new Date('2040-06-15T00:00:00Z'),
    end: schedulerEnd,
    after: new Date(schedulerEnd.getTime() + 1),
};

const createSchedulerSubscription = (status, date) => create({
    name: `Scheduler ${status}`,
    status,
    originalBillingDate: new Date('2040-06-01T00:00:00Z'),
    nextBillingDate: date,
    offer: ['Trial', 'Introductory'].includes(status) ? {
        type: status === 'Trial' ? 'freeTrial' : 'introductoryPrice',
        startDate: new Date('2040-06-01T00:00:00Z'),
        endDate: date,
        price: status === 'Trial' ? 0 : 20,
        currency: 'ILS',
        frequency: 'monthly',
    } : null,
});

const createSchedulerFixtures = async () => {
    const fixtures = [];

    for (const status of ['Active', 'Trial', 'Introductory', 'Canceled']) {
        for (const [position, date] of Object.entries(schedulerDates)) {
            const doc = await createSchedulerSubscription(status, date);
            fixtures.push({ status, position, doc });
        }
    }

    return fixtures;
};

const schedulerIds = docs =>
    docs.map(doc => String(doc._id)).sort();

test('scheduler queries: date boundaries, statuses and read-only behavior', async () => {
    await Subscription.deleteMany({});

    const fixtures = await createSchedulerFixtures();

    const noOffer = await create({
        status: 'Trial',
        nextBillingDate: schedulerStart,
        offer: null,
    });

    const beforeQueries = await Subscription.find({})
        .sort({ _id: 1 }).lean();

    const cases = [
        {
            method: 'findSubscriptionsBillingBetween',
            args: [schedulerStart, schedulerEnd],
            statuses: ['Active', 'Introductory'],
            positions: ['start', 'inside', 'end'],
        },
        {
            method: 'findSubscriptionsDueForRollover',
            args: [schedulerEnd],
            statuses: ['Active', 'Introductory'],
            positions: ['before', 'start', 'inside', 'end'],
        },
        {
            method: 'findSubscriptionsOfferEndingBetween',
            args: [schedulerStart, schedulerEnd],
            statuses: ['Trial', 'Introductory'],
            positions: ['start', 'inside', 'end'],
        },
        {
            method: 'findExpiredOffersToTransition',
            args: [schedulerEnd],
            statuses: ['Trial', 'Introductory'],
            positions: ['before', 'start', 'inside', 'end'],
        },
    ];

    for (const { method, args, statuses, positions } of cases) {
        const expected = fixtures
            .filter(({ status, position }) =>
                statuses.includes(status) &&
                positions.includes(position)
            )
            .map(({ doc }) => doc);

        const actual = await repo[method](...args);

        assert.deepEqual(
            schedulerIds(actual),
            schedulerIds(expected),
            `${method}: unexpected query results`
        );

        assert.ok(
            !schedulerIds(actual).includes(String(noOffer._id))
        );
    }

    const afterQueries = await Subscription.find({})
        .sort({ _id: 1 }).lean();

    assert.deepEqual(afterQueries, beforeQueries);
});

test('scheduler queries return empty arrays when no matches exist', async () => {
    await Subscription.deleteMany({});

    assert.deepEqual(
        await repo.findSubscriptionsBillingBetween(
            schedulerStart, schedulerEnd
        ),
        []
    );

    assert.deepEqual(
        await repo.findSubscriptionsDueForRollover(schedulerEnd),
        []
    );

    assert.deepEqual(
        await repo.findSubscriptionsOfferEndingBetween(
            schedulerStart, schedulerEnd
        ),
        []
    );

    assert.deepEqual(
        await repo.findExpiredOffersToTransition(schedulerEnd),
        []
    );
});

test('scheduler queries support identical start and end dates', async () => {
    await Subscription.deleteMany({});

    const fixtures = await createSchedulerFixtures();

    const cases = [
        {
            method: 'findSubscriptionsBillingBetween',
            statuses: ['Active', 'Introductory'],
        },
        {
            method: 'findSubscriptionsOfferEndingBetween',
            statuses: ['Trial', 'Introductory'],
        },
    ];

    for (const { method, statuses } of cases) {
        const expected = fixtures
            .filter(({ status, position }) =>
                statuses.includes(status) &&
                position === 'start'
            )
            .map(({ doc }) => doc);

        const actual = await repo[method](
            schedulerStart,
            schedulerStart
        );

        assert.deepEqual(
            schedulerIds(actual),
            schedulerIds(expected),
            `${method}: unexpected exact-date results`
        );
    }
});

test('subscription collection contains required scheduler indexes', async () => {
    const indexes = await Subscription.collection.indexes();

    const requiredIndexes = [
        {
            status: 1,
            nextBillingDate: 1,
        },
        {
            status: 1,
            'offer.endDate': 1,
        },
    ];

    for (const requiredIndex of requiredIndexes) {
        const exists = indexes.some(index =>
            JSON.stringify(Object.entries(index.key)) ===
            JSON.stringify(Object.entries(requiredIndex))
        );

        assert.ok(
            exists,
            `Missing required index: ${JSON.stringify(requiredIndex)}`
        );
    }
});


test('findAccessibleSubscriptionIds respects ownership and current membership', async () => {
    const owned = await create({
        ownerUserId: member._id
    });

    const accepted = await create({
        participants: [participant(member, 'Accepted')]
    });

    const invited = await create({
        participants: [participant(member, 'Pending')]
    });

    const unrelated = await create({
        participants: [participant(other, 'Accepted')]
    });

    const deleted = await create({});

    await Subscription.deleteOne({ _id: deleted._id });

    const candidates = [
        owned._id,
        accepted._id,
        invited._id,
        unrelated._id,
        deleted._id
    ].map(String);

    const lookup = async () => (
        await repo.findAccessibleSubscriptionIds(
            String(member._id),
            candidates
        )
    ).map(String).sort();

    assert.deepEqual(
        await lookup(),
        [owned._id, accepted._id, invited._id].map(String).sort()
    );

    await Subscription.updateOne(
        { _id: accepted._id },
        { $pull: { participants: { userId: member._id } } }
    );

    assert.deepEqual(
        await lookup(),
        [owned._id, invited._id].map(String).sort()
    );

    await Subscription.deleteOne({ _id: owned._id });

    assert.deepEqual(
        await lookup(),
        [String(invited._id)]
    );

    assert.deepEqual(
        await repo.findAccessibleSubscriptionIds(String(member._id), []),
        []
    );
});
