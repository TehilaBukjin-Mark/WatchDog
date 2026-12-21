const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  calculateCostSplit,
} = require('../../../src/modules/shared-subscriptions/shared-subscription.service');

const owner = (overrides = {}) => ({
  userId: 'owner',
  email: 'owner@example.com',
  invitationStatus: 'Accepted',
  isOwner: true,
  ...overrides,
});

const member = (number, overrides = {}) => ({
  userId: `member-${number}`,
  email: `member-${number}@example.com`,
  invitationStatus: 'Accepted',
  isOwner: false,
  ...overrides,
});

const cents = (amount) => Math.round(amount * 100);

describe('Cost split edge cases (Issue 5.2)', () => {
  it('assigns multiple remaining pennies to the owner, not one penny to each member', () => {
    const result = calculateCostSplit(0.05, [owner(), member(1), member(2)]);

    assert.deepEqual(result.map((p) => p.shareAmount), [0.03, 0.01, 0.01]);
    assert.equal(result.reduce((sum, p) => sum + cents(p.shareAmount), 0), 5);
  });

  it('assigns the entire price to the owner when there are fewer pennies than accepted participants', () => {
    const result = calculateCostSplit(0.01, [
      member(1), member(2), owner(), member(3),
    ]);

    assert.deepEqual(result.map((p) => p.shareAmount), [0, 0, 0.01, 0]);
  });

  it('assigns the remainder by isOwner rather than by participant array position', () => {
    const result = calculateCostSplit(10.01, [member(1), member(2), owner()]);

    assert.deepEqual(result.map((p) => p.userId), ['member-1', 'member-2', 'owner']);
    assert.deepEqual(result.map((p) => p.shareAmount), [3.33, 3.33, 3.35]);
    assert.equal(result.reduce((sum, p) => sum + cents(p.shareAmount), 0), 1001);
  });

  it('does not allocate a share to Pending users or unregistered entries even when accepted', () => {
    const result = calculateCostSplit(7.01, [
      member(1),
      member(2, { invitationStatus: 'Pending' }),
      owner(),
      member(3, { userId: null, invitationStatus: 'Accepted' }),
      member(4, { userId: null, invitationStatus: 'Pending' }),
    ]);

    assert.deepEqual(result.map((p) => p.shareAmount), [3.50, 0, 3.51, 0, 0]);
  });

  it('handles an empty participant list', () => {
    assert.deepEqual(calculateCostSplit(25, []), []);
  });

  it('does not alter the existing participant data or reuse input object references', () => {
    const participants = Object.freeze([
      Object.freeze(owner({ paymentStatus: 'Paid', paidAt: new Date('2026-12-01'), shareAmount: 99 })),
      Object.freeze(member(1, { paymentStatus: 'Unpaid', paidAt: null, shareAmount: 99 })),
    ]);
    const result = calculateCostSplit(19.99, participants);

    assert.deepEqual(result.map((p) => p.shareAmount), [10, 9.99]);
    for (const [index, p] of result.entries()) {
      assert.notStrictEqual(p, participants[index]);
      assert.equal(p.paymentStatus, participants[index].paymentStatus);
      assert.equal(p.paidAt, participants[index].paidAt);
      assert.equal(participants[index].shareAmount, 99);
    }
  });

  it('normalizes document-like participants via toObject without mutating the returned participant data', () => {
    const storedOwner = Object.freeze(owner({ shareAmount: 0 }));
    const storedMember = Object.freeze(member(1, { shareAmount: 0 }));
    let conversions = 0;
    const asDocument = (value) => ({
      toObject() {
        conversions += 1;
        return value;
      },
    });

    const result = calculateCostSplit(5.01, [
      asDocument(storedOwner), asDocument(storedMember),
    ]);

    assert.equal(conversions, 2);
    assert.deepEqual(result.map((p) => p.shareAmount), [2.51, 2.5]);
    assert.equal(storedOwner.shareAmount, 0);
    assert.equal(storedMember.shareAmount, 0);
  });

  it('conserves every penny and assigns all remainder cents to the owner across many valid price and group-size combinations', () => {
    const amounts = [0, 1, 2, 5, 7, 13, 99, 100, 101, 1099, 10000, 10001, 999999];

    for (let count = 1; count <= 12; count += 1) {
      const acceptedMembers = Array.from({ length: count - 1 }, (_, index) => member(index + 1));
      const participants = [
        ...acceptedMembers,
        member(100, { invitationStatus: 'Pending' }),
        owner(),
        member(101, { userId: null, invitationStatus: 'Pending' }),
      ];

      for (const expectedTotalCents of amounts) {
        const price = expectedTotalCents / 100;
        const result = calculateCostSplit(price, participants);
        const base = Math.floor(expectedTotalCents / count);
        const remainder = expectedTotalCents % count;
        const label = `price=${price}, accepted=${count}`;

        assert.equal(result.length, participants.length, label);
        assert.equal(result.reduce((sum, p) => sum + cents(p.shareAmount), 0), expectedTotalCents, label);
        for (const p of result) {
          const eligible = p.userId !== null && p.invitationStatus === 'Accepted';
          const expectedCents = !eligible ? 0 : base + (p.isOwner ? remainder : 0);
          assert.equal(p.shareAmount, expectedCents / 100, label);
        }
      }
    }
  });
});
