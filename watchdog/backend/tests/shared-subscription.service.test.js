
const test = require('node:test');
const assert = require('node:assert/strict');

const { calculateCostSplit } = require(
    '../src/modules/shared-subscriptions/shared-subscription.service'
);

test('splits 100 between three accepted participants', () => {
    const participants = [
        {
            userId: '1',
            isOwner: true,
            invitationStatus: 'Accepted'
        },
        {
            userId: '2',
            isOwner: false,
            invitationStatus: 'Accepted'
        },
        {
            userId: '3',
            isOwner: false,
            invitationStatus: 'Accepted'
        }
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 33.34);
    assert.equal(result[1].shareAmount, 33.33);
    assert.equal(result[2].shareAmount, 33.33);
});

test('splits 100 equally between two participants', () => {
    const participants = [
        {
            userId: '1',
            isOwner: true,
            invitationStatus: 'Accepted'
        },
        {
            userId: '2',
            isOwner: false,
            invitationStatus: 'Accepted'
        }
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 50);
    assert.equal(result[1].shareAmount, 50);
});

test('pending participants receive zero share', () => {
    const participants = [
        {
            userId: '1',
            isOwner: true,
            invitationStatus: 'Accepted'
        },
        {
            userId: '2',
            isOwner: false,
            invitationStatus: 'Pending'
        },
        {
            userId: null,
            isOwner: false,
            invitationStatus: 'Pending'
        }
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 100);
    assert.equal(result[1].shareAmount, 0);
    assert.equal(result[2].shareAmount, 0);
});

test('unregistered participants are excluded', () => {
    const participants = [
        {
            userId: '1',
            isOwner: true,
            invitationStatus: 'Accepted'
        },
        {
            userId: null,
            isOwner: false,
            invitationStatus: 'Accepted'
        }
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 100);
    assert.equal(result[1].shareAmount, 0);
});

test('handles zero subscription price', () => {
    const participants = [
        {
            userId: '1',
            isOwner: true,
            invitationStatus: 'Accepted'
        },
        {
            userId: '2',
            isOwner: false,
            invitationStatus: 'Accepted'
        }
    ];

    const result = calculateCostSplit(0, participants);

    assert.equal(result[0].shareAmount, 0);
    assert.equal(result[1].shareAmount, 0);
});

test('handles no accepted participants', () => {
    const participants = [
        {
            userId: '1',
            isOwner: false,
            invitationStatus: 'Pending'
        }
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 0);
});

test('does not mutate original participants', () => {
    const participants = [
        {
            userId: '1',
            isOwner: true,
            invitationStatus: 'Accepted',
            shareAmount: 0
        }
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(participants[0].shareAmount, 0);
    assert.equal(result[0].shareAmount, 100);
});