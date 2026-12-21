const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const env = require('../../../src/config/env');
const app = require('../../../src/app');
const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');
const Notification = require('../../../src/models/notification.model');
const emailService = require('../../../src/services-shared/email.service');

describe('Shared Notifications Integration Tests (Issue 4.2)', () => {
    const dbName = `watchdog_test_${randomUUID().replaceAll('-', '')}`;
    const originalSendEmail = emailService.sendEmail;

    let server;
    let baseUrl;
    let owner;
    let dana;
    let noa;
    let outsider;
    let sentEmails;

    const token = user => jwt.sign(
        { userId: String(user._id) },
        env.jwtSecret,
        { expiresIn: '1h' }
    );

    async function request(method, endpoint, user, body) {
        const response = await fetch(
            `${baseUrl}/api/v1/subscriptions${endpoint}`,
            {
                method,
                headers: {
                    Authorization: `Bearer ${token(user)}`,
                    'Content-Type': 'application/json',
                },
                body: body === undefined
                    ? undefined
                    : JSON.stringify(body),
            }
        );

        return {
            status: response.status,
            body: await response.json(),
        };
    }

    async function createSubscription(participantEmails = []) {
        const result = await request('POST', '', owner, {
            name: 'Netflix',
            category: 'Streaming',
            price: 100,
            currency: 'ILS',
            frequency: 'monthly',
            originalBillingDate: '2026-01-31T00:00:00.000Z',
            participantEmails,
        });

        assert.equal(result.status, 201, JSON.stringify(result.body));

        return result.body.data;
    }

    async function acceptInvitation(subscriptionId, user) {
        const result = await request(
            'PATCH',
            `/${subscriptionId}/participants/invitation`,
            user,
            { action: 'accept' }
        );

        assert.equal(result.status, 200, JSON.stringify(result.body));
    }

    async function clearNotifications() {
        await Notification.deleteMany({});
        sentEmails.length = 0;
    }

    async function assertRecipients(subscriptionId, type, users) {
        const notifications = await Notification.find({
            relatedEntityId: subscriptionId,
            type,
        });

        assert.deepEqual(
            notifications.map(n => String(n.userId)).sort(),
            users.map(user => String(user._id)).sort()
        );

        for (const notification of notifications) {
            assert.equal(notification.relatedEntityType, 'Subscription');
            assert.ok(notification.title);
            assert.ok(notification.message);
        }

        return notifications;
    }

    before(async () => {
        const uri = process.env.WATCHDOG_TEST_MONGO_URI;

        assert.ok(uri, 'WATCHDOG_TEST_MONGO_URI is required');
        assert.match(
            uri,
            /^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/?$/
        );

        assert.equal(mongoose.connection.readyState, 0);

        await mongoose.connect(uri, { dbName });
        assert.equal(mongoose.connection.name, dbName);

        await Promise.all([
            User.init(),
            Subscription.init(),
            Notification.init(),
        ]);

        await new Promise((resolve, reject) => {
            server = app.listen(0, '127.0.0.1', () => {
                baseUrl = `http://127.0.0.1:${server.address().port}`;
                resolve();
            });

            server.once('error', reject);
        });
    });

    beforeEach(async () => {
        assert.equal(mongoose.connection.name, dbName);

        await Promise.all([
            User.deleteMany({}),
            Subscription.deleteMany({}),
            Notification.deleteMany({}),
        ]);

        sentEmails = [];

        emailService.sendEmail = async email => {
            sentEmails.push(email);
        };

        [owner, dana, noa, outsider] = await User.create(
            ['owner', 'dana', 'noa', 'outsider'].map(name => ({
                name,
                email: `${name}@example.com`,
                passwordHash: 'hashed_pw',
                emailNotificationsEnabled: true,
            }))
        );
    });

    after(async () => {
        emailService.sendEmail = originalSendEmail;

        try {
            if (server) {
                await new Promise(resolve => server.close(resolve));
            }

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

    it('creates invitations for registered and unregistered participants', async () => {
        const subscription = await createSubscription([
            dana.email,
            'guest@example.com',
        ]);

        const notifications = await assertRecipients(
            subscription._id,
            'SharedInvite',
            [dana]
        );

        assert.equal(notifications[0].emailSent, true);

        assert.ok(
            notifications[0].dedupKey.startsWith(
                `invite:${subscription._id}:${dana.email}:`
            )
        );

        assert.deepEqual(
            sentEmails.map(email => email.to).sort(),
            [dana.email, 'guest@example.com'].sort()
        );
    });

    it('links pending invitations and creates notifications after registration', async () => {
        const guestEmail = 'new-guest@example.com';

        const first = await createSubscription([
            dana.email,
            guestEmail,
        ]);

        const second = await createSubscription([guestEmail]);

        const beforeRegistration = await Subscription.findById(first._id);
        const unlinked = beforeRegistration.participants.find(
            participant => participant.email === guestEmail
        );

        assert.equal(unlinked.userId, null);
        assert.equal(unlinked.invitationStatus, 'Pending');

        await clearNotifications();

        const response = await fetch(`${baseUrl}/api/v1/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: 'New Guest',
                email: guestEmail,
                password: 'Password123!',
            }),
        });

        const body = await response.json();

        assert.equal(response.status, 201, JSON.stringify(body));

        const guest = await User.findOne({ email: guestEmail });
        assert.ok(guest);

        for (const subscriptionId of [first._id, second._id]) {
            const saved = await Subscription.findById(subscriptionId);

            const participant = saved.participants.find(
                entry => entry.email === guestEmail
            );

            assert.equal(String(participant.userId), String(guest._id));
            assert.equal(participant.invitationStatus, 'Pending');

            const notifications = await assertRecipients(
                subscriptionId,
                'SharedInvite',
                [guest]
            );

            assert.equal(notifications.length, 1);

            assert.equal(
                notifications[0].dedupKey,
                `invite:${subscriptionId}:${guestEmail}:registration:${guest._id}`
            );
        }

        assert.equal(await Notification.countDocuments({}), 2);

        const duplicateResponse = await fetch(
            `${baseUrl}/api/v1/auth/register`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    name: 'Duplicate Guest',
                    email: guestEmail,
                    password: 'Password123!',
                }),
            }
        );

        assert.equal(duplicateResponse.status, 409);
        assert.equal(await Notification.countDocuments({}), 2);

        await acceptInvitation(first._id, guest);

        const accepted = await Subscription.findById(first._id);

        assert.equal(
            accepted.participants.find(
                entry => entry.email === guestEmail
            ).invitationStatus,
            'Accepted'
        );

        const stillPending = await Subscription.findById(second._id);

        assert.equal(
            stillPending.participants.find(
                entry => entry.email === guestEmail
            ).invitationStatus,
            'Pending'
        );
    });

    it('does not send duplicate invitations when adding an existing participant', async () => {
        const subscription = await createSubscription();

        const endpoint = `/${subscription._id}/participants`;

        const first = await request(
            'POST',
            endpoint,
            owner,
            { emails: [dana.email] }
        );

        assert.equal(first.status, 201);

        const duplicate = await request(
            'POST',
            endpoint,
            owner,
            { emails: [dana.email] }
        );

        assert.equal(duplicate.status, 409);

        await assertRecipients(
            subscription._id,
            'SharedInvite',
            [dana]
        );

        assert.equal(sentEmails.length, 1);
    });

    it('notifies registered participants when the owner updates a subscription', async () => {
        const subscription = await createSubscription([
            dana.email,
            noa.email,
        ]);

        await acceptInvitation(subscription._id, dana);
        await clearNotifications();

        const result = await request(
            'PUT',
            `/${subscription._id}`,
            owner,
            { price: 120 }
        );

        assert.equal(result.status, 200, JSON.stringify(result.body));

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [dana, noa]
        );

        assert.deepEqual(
            sentEmails.map(email => email.to).sort(),
            [dana.email, noa.email].sort()
        );
    });

    it('notifies registered participants when a shared subscription is canceled', async () => {
        const subscription = await createSubscription([
            dana.email,
            noa.email,
        ]);

        await acceptInvitation(subscription._id, dana);
        await clearNotifications();

        const result = await request(
            'PATCH',
            `/${subscription._id}/cancel`,
            owner
        );

        assert.equal(result.status, 200, JSON.stringify(result.body));

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [dana, noa]
        );

        const stored = await Subscription.findById(subscription._id);

        assert.equal(stored.status, 'Canceled');
    });
    it('prevents duplicate cancellation and notifications during concurrent requests', async () => {
    const subscription = await createSubscription([
        dana.email,
        noa.email,
    ]);

    await acceptInvitation(subscription._id, dana);
    await clearNotifications();

    const cancel = () => request(
        'PATCH',
        `/${subscription._id}/cancel`,
        owner
    );

    const results = await Promise.all([
        cancel(),
        cancel(),
    ]);

    assert.deepEqual(
        results.map(result => result.status).sort(),
        [200, 400]
    );

    const stored = await Subscription.findById(subscription._id);

    assert.equal(stored.status, 'Canceled');
    assert.ok(stored.canceledAt);

    const originalCanceledAt = stored.canceledAt.getTime();

    const repeatedCancel = await cancel();
    assert.equal(repeatedCancel.status, 400);

    const afterRetry = await Subscription.findById(subscription._id);

    assert.equal(
        afterRetry.canceledAt.getTime(),
        originalCanceledAt
    );

    await assertRecipients(
        subscription._id,
        'SharedUpdate',
        [dana, noa]
    );
});


it('prevents an update from reactivating a concurrently canceled subscription', async () => {
    const subscriptionRepository = require(
        '../../../src/repositories/subscription.repository'
    );

    const subscription = await createSubscription([dana.email]);

    await acceptInvitation(subscription._id, dana);
    await clearNotifications();

    const originalUpdate =
        subscriptionRepository.updateSubscriptionById;

    let cancellationSimulated = false;

    subscriptionRepository.updateSubscriptionById = async (...args) => {
        if (!cancellationSimulated) {
            cancellationSimulated = true;

            await Subscription.findByIdAndUpdate(
                subscription._id,
                {
                    status: 'Canceled',
                    canceledAt: new Date(),
                }
            );
        }

        return originalUpdate(...args);
    };

    try {
        const result = await request(
            'PUT',
            `/${subscription._id}`,
            owner,
            {
                name: 'Updated subscription',
                offer: null,
            }
        );

        assert.equal(cancellationSimulated, true);
        assert.equal(result.status, 400);

        const stored = await Subscription.findById(subscription._id);

        assert.equal(stored.status, 'Canceled');
        assert.equal(stored.name, subscription.name);
        assert.ok(stored.canceledAt);

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            []
        );
    } finally {
        subscriptionRepository.updateSubscriptionById = originalUpdate;
    }
});

it('returns 404 when a subscription is deleted during an update', async () => {
    const subscriptionRepository = require(
        '../../../src/repositories/subscription.repository'
    );

    const subscription = await createSubscription([dana.email]);

    await acceptInvitation(subscription._id, dana);
    await clearNotifications();

    const originalUpdate =
        subscriptionRepository.updateSubscriptionById;

    let deletionSimulated = false;

    subscriptionRepository.updateSubscriptionById = async (...args) => {
        if (!deletionSimulated) {
            deletionSimulated = true;

            await Subscription.deleteOne({
                _id: subscription._id,
            });
        }

        return originalUpdate(...args);
    };

    try {
        const result = await request(
            'PUT',
            `/${subscription._id}`,
            owner,
            { name: 'Updated subscription' }
        );

        assert.equal(deletionSimulated, true);
        assert.equal(result.status, 404);
        assert.equal(result.body.error.code, 'RESOURCE_NOT_FOUND');

        const stored = await Subscription.findById(subscription._id);

        assert.equal(stored, null);

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            []
        );
    } finally {
        subscriptionRepository.updateSubscriptionById = originalUpdate;
    }
});

    it('notifies a removed participant', async () => {
        const subscription = await createSubscription([dana.email]);

        await acceptInvitation(subscription._id, dana);
        await clearNotifications();

        const result = await request(
            'DELETE',
            `/${subscription._id}/participants/${dana._id}`,
            owner
        );

        assert.equal(result.status, 200, JSON.stringify(result.body));

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [dana]
        );

        assert.equal(sentEmails.length, 1);
        assert.equal(sentEmails[0].to, dana.email);
    });

    it('preserves the invitation and notification when email delivery fails', async () => {
        emailService.sendEmail = async () => {
            throw new Error('Temporary email provider failure');
        };

        const subscription = await createSubscription([dana.email]);

        const notifications = await assertRecipients(
            subscription._id,
            'SharedInvite',
            [dana]
        );

        assert.equal(notifications[0].emailSent, false);

        const stored = await Subscription.findById(subscription._id);

        assert.ok(stored.participants.some(
            participant =>
                participant.email === dana.email &&
                participant.invitationStatus === 'Pending'
        ));
    });

    it('stores notifications without sending email when email preferences are disabled', async () => {
        await User.findByIdAndUpdate(dana._id, {
            emailNotificationsEnabled: false,
        });

        const subscription = await createSubscription([dana.email]);

        const notifications = await assertRecipients(
            subscription._id,
            'SharedInvite',
            [dana]
        );

        assert.equal(notifications[0].emailSent, false);
        assert.equal(sentEmails.length, 0);
    });

    it('notifies accepted participants when another participant changes payment status', async () => {
        const guestEmail = 'unlinked-guest@example.test';

        const subscription = await createSubscription([
            dana.email,
            noa.email,
            outsider.email,
            guestEmail,
        ]);

        const beforePayment = await Subscription.findById(subscription._id);

        const guest = beforePayment.participants.find(
            participant => participant.email === guestEmail
        );

        assert.ok(guest);
        assert.ok(!guest.userId);
        assert.equal(guest.invitationStatus, 'Pending');

        await acceptInvitation(subscription._id, dana);
        await acceptInvitation(subscription._id, noa);
        await clearNotifications();

        const result = await request(
            'PATCH',
            `/${subscription._id}/participants/payment`,
            dana,
            { paymentStatus: 'Paid' }
        );

        assert.equal(result.status, 200, JSON.stringify(result.body));

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [owner, noa]
        );

        assert.deepEqual(
            sentEmails.map(email => email.to).sort(),
            [owner.email, noa.email].sort()
        );

        const stored = await Subscription.findById(subscription._id);
        const participant = stored.participants.find(
            p => String(p.userId) === String(dana._id)
        );

        assert.equal(participant.paymentStatus, 'Paid');
        assert.ok(participant.paidAt);
    });

    it('does not create another notification when payment status is unchanged', async () => {
        const subscription = await createSubscription([dana.email]);

        await acceptInvitation(subscription._id, dana);
        await clearNotifications();

        const endpoint = `/${subscription._id}/participants/payment`;

        const first = await request(
            'PATCH',
            endpoint,
            dana,
            { paymentStatus: 'Paid' }
        );

        assert.equal(first.status, 200);

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [owner]
        );

        const second = await request(
            'PATCH',
            endpoint,
            dana,
            { paymentStatus: 'Paid' }
        );

        assert.equal(second.status, 200);

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [owner]
        );

        assert.equal(sentEmails.length, 1);
    });

    it('prevents duplicate notifications during concurrent payment updates', async () => {
        const subscription = await createSubscription([
            dana.email,
            noa.email,
        ]);

        await acceptInvitation(subscription._id, dana);
        await acceptInvitation(subscription._id, noa);
        await clearNotifications();

        const endpoint = `/${subscription._id}/participants/payment`;

        const results = await Promise.all([
            request('PATCH', endpoint, dana, {
                paymentStatus: 'Paid',
            }),
            request('PATCH', endpoint, dana, {
                paymentStatus: 'Paid',
            }),
        ]);

        for (const result of results) {
            assert.equal(result.status, 200, JSON.stringify(result.body));
        }

        await assertRecipients(
            subscription._id,
            'SharedUpdate',
            [owner, noa]
        );

        assert.deepEqual(
            sentEmails.map(email => email.to).sort(),
            [owner.email, noa.email].sort()
        );

        const stored = await Subscription.findById(subscription._id);
        const participant = stored.participants.find(
            p => String(p.userId) === String(dana._id)
        );

        assert.equal(participant.paymentStatus, 'Paid');
        assert.ok(participant.paidAt);

        for (const result of results) {
            assert.equal(result.body.data.participant.paymentStatus, 'Paid');
            assert.equal(
                new Date(result.body.data.participant.paidAt).getTime(),
                participant.paidAt.getTime()
            );
        }
    });

    it('prevents duplicate notifications during concurrent invitations', async () => {
        const subscription = await createSubscription();
        const endpoint = `/${subscription._id}/participants`;

        const results = await Promise.all([
            request('POST', endpoint, owner, {
                emails: [dana.email],
            }),
            request('POST', endpoint, owner, {
                emails: [dana.email],
            }),
        ]);

        assert.deepEqual(
            results.map(result => result.status).sort(),
            [201, 409]
        );

        await assertRecipients(
            subscription._id,
            'SharedInvite',
            [dana]
        );

        assert.equal(sentEmails.length, 1);
        assert.equal(sentEmails[0].to, dana.email);
    });

});
