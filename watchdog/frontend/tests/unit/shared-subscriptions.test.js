import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

const storage = new Map();

if (typeof globalThis.localStorage === 'undefined') {
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        writable: true,
        value: {
            getItem: (key) => (storage.has(key) ? storage.get(key) : null),
            setItem: (key, val) => storage.set(key, String(val)),
            removeItem: (key) => storage.delete(key),
            clear: () => storage.clear()
        }
    });
}

import mockClient, {
    resetMockStore
} from '../../src/mocks/mockClient.js';

const NETFLIX_ID = '674f20001122334455667788';
const SPOTIFY_ID = '674f20001122334455667794';
const ICLOUD_ID = '674f20001122334455667789';
const DISNEY_ID = '674f20001122334455667793';
const MISSING_ID = '000000000000000000000000';

const inviteParticipants = (id, emails) =>
    mockClient.post(`/subscriptions/${id}/participants`, { emails });

const getSubscription = async (id) =>
    (await mockClient.get(`/subscriptions/${id}`)).data;

const expectApiError = async (operation, status, code) => {
    await assert.rejects(
        operation,
        (error) =>
            error.status === status &&
            error.error?.code === code
    );
};

describe('Shared Subscriptions Mock API (Issue 4.3)', () => {
    beforeEach(() => {
        localStorage.clear();
        resetMockStore();
    });

    describe('Participant invitations', () => {
        it('identifies registered and unregistered participants during creation', async () => {
            const response = await mockClient.post('/subscriptions', {
                name: 'Shared Creation Test',
                category: 'Other',
                price: 100,
                currency: 'ILS',
                frequency: 'monthly',
                installmentsCount: 1,
                originalBillingDate: '2026-12-15T00:00:00.000Z',
                offer: null,
                participantEmails: [
                    'dana@example.com',
                    'new@example.com'
                ]
            });

            assert.equal(response.success, true);

            const subscription = await getSubscription(response.data._id);

            const registered = subscription.participants.find(
                (p) => p.email === 'dana@example.com'
            );

            const unregistered = subscription.participants.find(
                (p) => p.email === 'new@example.com'
            );

            assert.ok(registered);
            assert.ok(unregistered);

            assert.equal(registered.userId, '674f1a2b3c4d5e6f7a8b9c02');
            assert.equal(registered.name, 'Dana Cohen');

            assert.equal(unregistered.userId, null);
            assert.equal(unregistered.name, null);

            for (const participant of [registered, unregistered]) {
                assert.equal(participant.invitationStatus, 'Pending');
                assert.equal(participant.paymentStatus, 'Unpaid');
                assert.equal(participant.paidAt, null);
                assert.equal(participant.shareAmount, 0);
            }

            assert.equal(subscription.isShared, true);
            assert.equal(subscription.isOwner, true);
            assert.equal(subscription.participants.length, 3);
            assert.equal(subscription.acceptedParticipantsCount, 1);
            assert.equal(subscription.personalShare, 100);
        });

        it('invites a registered user as a pending participant', async () => {
            const response = await inviteParticipants(
                ICLOUD_ID,
                ['dana@example.com']
            );

            assert.equal(response.success, true);

            const participant = response.data.participants.find(
                (p) => p.email === 'dana@example.com'
            );

            assert.ok(participant);
            assert.ok(participant.userId);
            assert.equal(participant.name, 'Dana Cohen');
            assert.equal(participant.invitationStatus, 'Pending');
            assert.equal(participant.paymentStatus, 'Unpaid');
            assert.equal(participant.paidAt, null);
            assert.equal(participant.shareAmount, 0);
        });

        it('invites an unregistered user without a user ID', async () => {
            const response = await inviteParticipants(
                NETFLIX_ID,
                ['new@example.com']
            );

            const participant = response.data.participants.find(
                (p) => p.email === 'new@example.com'
            );

            assert.ok(participant);
            assert.equal(participant.userId, null);
            assert.equal(participant.name, null);
            assert.equal(participant.invitationStatus, 'Pending');
            assert.equal(participant.paymentStatus, 'Unpaid');
            assert.equal(participant.shareAmount, 0);
        });

        it('converts a personal subscription into a shared subscription', async () => {
            await inviteParticipants(ICLOUD_ID, ['dana@example.com']);

            const subscription = await getSubscription(ICLOUD_ID);

            assert.equal(subscription.isShared, true);
            assert.equal(subscription.isOwner, true);
            assert.equal(subscription.participants.length, 2);
            assert.equal(subscription.acceptedParticipantsCount, 1);

            const owner = subscription.participants.find(
                (p) => p.isOwner
            );

            assert.ok(owner);
            assert.equal(owner.invitationStatus, 'Accepted');
            assert.equal(owner.shareAmount, 11.90);
            assert.equal(subscription.personalShare, 11.90);
        });

        it('preserves existing shares and payment states when inviting a participant', async () => {
            const before = await getSubscription(NETFLIX_ID);

            await inviteParticipants(NETFLIX_ID, ['new@example.com']);

            const after = await getSubscription(NETFLIX_ID);

            assert.equal(after.acceptedParticipantsCount, 3);
            assert.equal(after.personalShare, before.personalShare);
            assert.equal(
                after.currentMonthExpectedILS,
                before.currentMonthExpectedILS
            );

            for (const previous of before.participants) {
                const current = after.participants.find(
                    (p) => p.email === previous.email
                );

                assert.deepEqual(current, previous);
            }
        });

        it('normalizes and deduplicates invitation emails', async () => {
            const response = await inviteParticipants(
                ICLOUD_ID,
                [' DANA@example.com ', 'dana@example.com']
            );

            const matches = response.data.participants.filter(
                (p) => p.email === 'dana@example.com'
            );

            assert.equal(matches.length, 1);
        });

        it('rejects an existing participant', async () => {
            await expectApiError(
                () => inviteParticipants(NETFLIX_ID, ['dana@example.com']),
                409,
                'PARTICIPANT_ALREADY_EXISTS'
            );
        });

        it('rejects an invitation to the owner', async () => {
            await expectApiError(
                () => inviteParticipants(ICLOUD_ID, ['ayala@example.com']),
                409,
                'PARTICIPANT_ALREADY_EXISTS'
            );
        });

        it('rejects invitations from non-owner participants', async () => {
            await expectApiError(
                () => inviteParticipants(SPOTIFY_ID, ['new@example.com']),
                403,
                'NOT_SUBSCRIPTION_OWNER'
            );
        });

        it('rejects invalid invitation emails', async () => {
            await expectApiError(
                () => inviteParticipants(ICLOUD_ID, ['invalid-email']),
                400,
                'VALIDATION_ERROR'
            );
        });

        it('rejects an empty invitation list', async () => {
            await expectApiError(
                () => inviteParticipants(ICLOUD_ID, []),
                400,
                'VALIDATION_ERROR'
            );
        });

        it('rejects invitations to canceled subscriptions', async () => {
            await expectApiError(
                () => inviteParticipants(DISNEY_ID, ['new@example.com']),
                400,
                'BUSINESS_RULE_VIOLATION'
            );
        });

        it('rejects invitations to nonexistent subscriptions', async () => {
            await expectApiError(
                () => inviteParticipants(MISSING_ID, ['new@example.com']),
                404,
                'RESOURCE_NOT_FOUND'
            );
        });

        it('does not partially modify a subscription when an invitation fails', async () => {
            const before = await getSubscription(NETFLIX_ID);

            await expectApiError(
                () => inviteParticipants(
                    NETFLIX_ID,
                    ['new@example.com', 'dana@example.com']
                ),
                409,
                'PARTICIPANT_ALREADY_EXISTS'
            );

            const after = await getSubscription(NETFLIX_ID);

            assert.deepEqual(after, before);
        });
    });
});

describe('Participant removal and leaving subscriptions', () => {
    beforeEach(() => {
        localStorage.clear();
        resetMockStore();
    });

    const removeParticipant = (id, identifier) =>
        mockClient.delete(
            `/subscriptions/${id}/participants/${encodeURIComponent(identifier)}`
        );

    it('allows the owner to remove an accepted participant and recalculates shares', async () => {
        const response = await removeParticipant(
            NETFLIX_ID,
            'dana@example.com'
        );

        const subscription = response.data;

        assert.equal(response.success, true);
        assert.equal(subscription.participants.length, 2);
        assert.equal(subscription.acceptedParticipantsCount, 2);
        assert.equal(subscription.personalShare, 34.95);

        assert.ok(
            subscription.participants.every(
                (p) => p.shareAmount === 34.95
            )
        );

        assert.equal(
            subscription.participants.find((p) => p.isOwner).paymentStatus,
            'Paid'
        );
    });

    it('allows removal by user ID', async () => {
        const subscription = await getSubscription(NETFLIX_ID);
        const participant = subscription.participants.find(
            (p) => p.email === 'dana@example.com'
        );

        const response = await removeParticipant(
            NETFLIX_ID,
            participant.userId
        );

        assert.equal(response.data.participants.length, 2);
    });

    it('removes a pending participant without changing accepted shares', async () => {
        await inviteParticipants(NETFLIX_ID, ['new@example.com']);

        const response = await removeParticipant(
            NETFLIX_ID,
            'new@example.com'
        );

        assert.equal(response.data.participants.length, 3);
        assert.equal(response.data.acceptedParticipantsCount, 3);
        assert.equal(response.data.personalShare, 23.30);
    });

    it('allows a participant to leave a shared subscription', async () => {
        const response = await removeParticipant(
            SPOTIFY_ID,
            'ayala@example.com'
        );

        assert.equal(response.success, true);
        assert.equal(response.data.participants.length, 1);
        assert.equal(response.data.acceptedParticipantsCount, 1);
        assert.equal(response.data.participants[0].shareAmount, 39.90);
        assert.equal(response.data.personalShare, 0);

        const list = await mockClient.get('/subscriptions');

        assert.ok(
            !list.data.subscriptions.some(
                (subscription) => subscription._id === SPOTIFY_ID
            )
        );
    });

    it('denies direct access after leaving a subscription', async () => {
        await removeParticipant(SPOTIFY_ID, 'ayala@example.com');

        await expectApiError(
            () => getSubscription(SPOTIFY_ID),
            403,
            'FORBIDDEN'
        );
    });

    it('prevents the owner from leaving', async () => {
        await expectApiError(
            () => removeParticipant(NETFLIX_ID, 'ayala@example.com'),
            422,
            'OWNER_CANNOT_LEAVE'
        );
    });

    it('prevents a member from removing another participant', async () => {
        await expectApiError(
            () => removeParticipant(SPOTIFY_ID, 'dana@example.com'),
            403,
            'FORBIDDEN'
        );
    });

    it('rejects removal of a nonexistent participant', async () => {
        await expectApiError(
            () => removeParticipant(NETFLIX_ID, 'missing@example.com'),
            404,
            'RESOURCE_NOT_FOUND'
        );
    });

    it('rejects removal from a nonexistent subscription', async () => {
        await expectApiError(
            () => removeParticipant(MISSING_ID, 'dana@example.com'),
            404,
            'RESOURCE_NOT_FOUND'
        );
    });

    it('preserves subscription data when removal is forbidden', async () => {
        const before = await getSubscription(SPOTIFY_ID);

        await expectApiError(
            () => removeParticipant(SPOTIFY_ID, 'dana@example.com'),
            403,
            'FORBIDDEN'
        );

        const after = await getSubscription(SPOTIFY_ID);

        assert.deepEqual(after, before);
    });
});

describe('Invitation responses', () => {
    const PENDING_ID = '674f20001122334455667795';

    const respondToInvitation = (id, action) =>
        mockClient.patch(
            `/subscriptions/${id}/participants/invitation`,
            { action }
        );

    beforeEach(() => {
        localStorage.clear();
        resetMockStore();
    });

    it('allows access to pending subscription details without listing it', async () => {
        const subscription = await getSubscription(PENDING_ID);
        const list = await mockClient.get('/subscriptions');

        assert.equal(subscription.personalShare, 0);
        assert.equal(subscription.isOwner, false);

        assert.equal(
            subscription.participants.find(
                (p) => p.email === 'ayala@example.com'
            ).invitationStatus,
            'Pending'
        );

        assert.ok(
            !list.data.subscriptions.some(
                (s) => s._id === PENDING_ID
            )
        );
    });

    it('accepts an invitation and recalculates participant shares', async () => {
        const response = await respondToInvitation(
            PENDING_ID,
            'accept'
        );

        const subscription = response.data;

        assert.equal(response.success, true);
        assert.equal(subscription.acceptedParticipantsCount, 2);
        assert.equal(subscription.personalShare, 23.95);
        assert.equal(subscription.personalShareILS, 23.95);

        assert.ok(
            subscription.participants.every(
                (p) => p.shareAmount === 23.95
            )
        );

        const participant = subscription.participants.find(
            (p) => p.email === 'ayala@example.com'
        );

        assert.equal(participant.invitationStatus, 'Accepted');
        assert.equal(participant.paymentStatus, 'Unpaid');
        assert.equal(participant.paidAt, null);
    });

    it('adds an accepted subscription to the personal list', async () => {
        await respondToInvitation(PENDING_ID, 'accept');

        const list = await mockClient.get('/subscriptions');

        const subscription = list.data.subscriptions.find(
            (s) => s._id === PENDING_ID
        );

        assert.ok(subscription);
        assert.equal(subscription.personalShare, 23.95);
        assert.equal(subscription.isOwner, false);
    });

    it('declines an invitation and removes the pending participant', async () => {
        const response = await respondToInvitation(
            PENDING_ID,
            'decline'
        );

        assert.equal(response.success, true);
        assert.equal(response.data.participants.length, 1);
        assert.equal(response.data.acceptedParticipantsCount, 1);
        assert.equal(response.data.participants[0].shareAmount, 47.90);
        assert.equal(response.data.personalShare, 0);

        const list = await mockClient.get('/subscriptions');

        assert.ok(
            !list.data.subscriptions.some(
                (s) => s._id === PENDING_ID
            )
        );
    });

    it('denies subscription access after declining an invitation', async () => {
        await respondToInvitation(PENDING_ID, 'decline');

        await expectApiError(
            () => getSubscription(PENDING_ID),
            403,
            'FORBIDDEN'
        );
    });

    it('rejects accepting an already accepted invitation', async () => {
        await respondToInvitation(PENDING_ID, 'accept');

        await expectApiError(
            () => respondToInvitation(PENDING_ID, 'accept'),
            400,
            'BUSINESS_RULE_VIOLATION'
        );
    });

    it('rejects declining an already accepted invitation', async () => {
        await expectApiError(
            () => respondToInvitation(SPOTIFY_ID, 'decline'),
            400,
            'BUSINESS_RULE_VIOLATION'
        );
    });

    it('prevents the owner from declining', async () => {
        await expectApiError(
            () => respondToInvitation(NETFLIX_ID, 'decline'),
            422,
            'OWNER_CANNOT_LEAVE'
        );
    });

    it('rejects responses from users without an invitation', async () => {
        await respondToInvitation(PENDING_ID, 'decline');

        await expectApiError(
            () => respondToInvitation(PENDING_ID, 'accept'),
            403,
            'FORBIDDEN'
        );
    });

    it('rejects invalid invitation actions without modifying data', async () => {
        const before = await getSubscription(PENDING_ID);

        await expectApiError(
            () => respondToInvitation(PENDING_ID, 'invalid'),
            400,
            'VALIDATION_ERROR'
        );

        const after = await getSubscription(PENDING_ID);

        assert.deepEqual(after, before);
    });

    it('rejects responses to nonexistent subscriptions', async () => {
        await expectApiError(
            () => respondToInvitation(MISSING_ID, 'accept'),
            404,
            'RESOURCE_NOT_FOUND'
        );
    });
});

describe('Participant payment status', () => {
    const PENDING_ID = '674f20001122334455667795';

    const updatePayment = (id, paymentStatus) =>
        mockClient.patch(
            `/subscriptions/${id}/participants/payment`,
            { paymentStatus }
        );

    beforeEach(() => {
        localStorage.clear();
        resetMockStore();
    });

    it('allows an accepted participant to mark their payment as paid', async () => {
        const response = await updatePayment(SPOTIFY_ID, 'Paid');

        assert.equal(response.success, true);
        assert.equal(response.data.subscriptionId, SPOTIFY_ID);
        assert.equal(response.data.participant.email, 'ayala@example.com');
        assert.equal(response.data.participant.paymentStatus, 'Paid');
        assert.ok(response.data.participant.paidAt);
        assert.ok(
            !Number.isNaN(Date.parse(response.data.participant.paidAt))
        );

        const subscription = await getSubscription(SPOTIFY_ID);
        const participant = subscription.participants.find(
            (p) => p.email === 'ayala@example.com'
        );

        assert.equal(participant.paymentStatus, 'Paid');
        assert.equal(
            participant.paidAt,
            response.data.participant.paidAt
        );
    });

    it('clears the payment timestamp when marking a payment as unpaid', async () => {
        await updatePayment(SPOTIFY_ID, 'Paid');

        const response = await updatePayment(SPOTIFY_ID, 'Unpaid');

        assert.equal(response.data.participant.paymentStatus, 'Unpaid');
        assert.equal(response.data.participant.paidAt, null);

        const subscription = await getSubscription(SPOTIFY_ID);
        const participant = subscription.participants.find(
            (p) => p.email === 'ayala@example.com'
        );

        assert.equal(participant.paymentStatus, 'Unpaid');
        assert.equal(participant.paidAt, null);
    });

    it('allows the owner to update their own payment status', async () => {
        const response = await updatePayment(NETFLIX_ID, 'Unpaid');

        assert.equal(response.success, true);
        assert.equal(response.data.participant.paymentStatus, 'Unpaid');
        assert.equal(response.data.participant.paidAt, null);
    });

    it('preserves other participants and subscription costs', async () => {
        const before = await getSubscription(SPOTIFY_ID);

        await updatePayment(SPOTIFY_ID, 'Paid');

        const after = await getSubscription(SPOTIFY_ID);

        assert.equal(after.personalShare, before.personalShare);
        assert.equal(after.personalShareILS, before.personalShareILS);
        assert.equal(after.totalActivePrice, before.totalActivePrice);
        assert.equal(
            after.currentMonthExpectedILS,
            before.currentMonthExpectedILS
        );
        assert.equal(
            after.acceptedParticipantsCount,
            before.acceptedParticipantsCount
        );

        assert.deepEqual(
            after.participants.find((p) => p.isOwner),
            before.participants.find((p) => p.isOwner)
        );
    });

    it('rejects payment updates from pending participants', async () => {
        await expectApiError(
            () => updatePayment(PENDING_ID, 'Paid'),
            403,
            'FORBIDDEN'
        );
    });

    it('rejects payment updates for personal subscriptions', async () => {
        await expectApiError(
            () => updatePayment(ICLOUD_ID, 'Paid'),
            403,
            'FORBIDDEN'
        );
    });

    it('rejects payment updates after leaving a subscription', async () => {
        await mockClient.delete(
            `/subscriptions/${SPOTIFY_ID}/participants/ayala%40example.com`
        );

        await expectApiError(
            () => updatePayment(SPOTIFY_ID, 'Paid'),
            403,
            'FORBIDDEN'
        );
    });

    it('rejects invalid payment status without modifying data', async () => {
        const before = await getSubscription(SPOTIFY_ID);

        await expectApiError(
            () => updatePayment(SPOTIFY_ID, 'Invalid'),
            400,
            'VALIDATION_ERROR'
        );

        const after = await getSubscription(SPOTIFY_ID);

        assert.deepEqual(after, before);
    });

    it('rejects payment updates for nonexistent subscriptions', async () => {
        await expectApiError(
            () => updatePayment(MISSING_ID, 'Paid'),
            404,
            'RESOURCE_NOT_FOUND'
        );
    });

    it('allows payment updates after accepting an invitation', async () => {
        await mockClient.patch(
            `/subscriptions/${PENDING_ID}/participants/invitation`,
            { action: 'accept' }
        );

        const response = await updatePayment(PENDING_ID, 'Paid');

        assert.equal(response.success, true);
        assert.equal(response.data.participant.paymentStatus, 'Paid');
        assert.ok(response.data.participant.paidAt);
    });
});
