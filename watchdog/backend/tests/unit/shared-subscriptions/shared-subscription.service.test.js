const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateCostSplit,
} = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

describe('calculateCostSplit (Unit Tests)', () => {
  it('splits evenly among registered Accepted participants and sets Pending to 0', () => {
    const participants = [
      { userId: 'u1', email: 'owner@test.com', isOwner: true, invitationStatus: 'Accepted' },
      { userId: 'u2', email: 'dana@test.com', isOwner: false, invitationStatus: 'Accepted' },
      { userId: 'u3', email: 'pending@test.com', isOwner: false, invitationStatus: 'Pending' },
      { userId: null, email: 'guest@test.com', isOwner: false, invitationStatus: 'Pending' },
    ];

    const result = calculateCostSplit(60, participants);

    assert.equal(result[0].shareAmount, 30);
    assert.equal(result[1].shareAmount, 30);
    assert.equal(result[2].shareAmount, 0);
    assert.equal(result[3].shareAmount, 0);
  });

  it('rounds down for members and assigns the penny remainder to the Owner (100 / 3)', () => {
    const participants = [
      { userId: 'u1', email: 'owner@test.com', isOwner: true, invitationStatus: 'Accepted' },
      { userId: 'u2', email: 'm1@test.com', isOwner: false, invitationStatus: 'Accepted' },
      { userId: 'u3', email: 'm2@test.com', isOwner: false, invitationStatus: 'Accepted' },
    ];

    const result = calculateCostSplit(100, participants);

    assert.equal(result[0].shareAmount, 33.34);
    assert.equal(result[1].shareAmount, 33.33);
    assert.equal(result[2].shareAmount, 33.33);
  });

  it('returns 0 shareAmount for all participants when active price is 0 (Trial)', () => {
    const participants = [
      { userId: 'u1', email: 'owner@test.com', isOwner: true, invitationStatus: 'Accepted' },
      { userId: 'u2', email: 'm1@test.com', isOwner: false, invitationStatus: 'Accepted' },
    ];

    const result = calculateCostSplit(0, participants);

    assert.equal(result[0].shareAmount, 0);
    assert.equal(result[1].shareAmount, 0);
  });
});