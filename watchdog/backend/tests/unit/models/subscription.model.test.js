const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Subscription = require('../../../src/models/subscription.model');

const createValidSubscription = (overrides = {}) => ({
  ownerUserId: new mongoose.Types.ObjectId(),
  name: 'Netflix',
  price: 69.9,
  currency: 'ILS',
  originalBillingDate: new Date('2026-01-15T00:00:00.000Z'),
  nextBillingDate: new Date('2026-12-15T00:00:00.000Z'),
  ...overrides,
});

describe('Subscription Model Unit Tests (Issue 1.1)', () => {
  it('accepts a valid subscription and applies schema defaults', () => {
    const sub = new Subscription(createValidSubscription());
    assert.equal(sub.validateSync(), undefined);
    assert.equal(sub.category, 'Other');
    assert.equal(sub.icon, null);
    assert.equal(sub.frequency, 'monthly');
    assert.equal(sub.installmentsCount, 1);
    assert.equal(sub.status, 'Active');
    assert.equal(sub.offer, null);
    assert.deepEqual(sub.participants, []);
    assert.equal(sub.canceledAt, null);
  });

  for (const field of [
    'ownerUserId',
    'name',
    'price',
    'currency',
    'originalBillingDate',
    'nextBillingDate',
  ]) {
    it(`rejects missing required field: ${field}`, () => {
      const sub = new Subscription(createValidSubscription({ [field]: undefined }));
      assert.ok(sub.validateSync()?.errors[field]);
    });
  }

  it('rejects negative price and non-integer or zero installmentsCount', () => {
    const negPrice = new Subscription(createValidSubscription({ price: -10 }));
    assert.ok(negPrice.validateSync()?.errors.price);

    const zeroInst = new Subscription(createValidSubscription({ installmentsCount: 0 }));
    assert.ok(zeroInst.validateSync()?.errors.installmentsCount);

    const floatInst = new Subscription(createValidSubscription({ installmentsCount: 2.5 }));
    assert.ok(floatInst.validateSync()?.errors.installmentsCount);
  });

  it('validates currency, frequency, category and status enums', () => {
    const badCurrency = new Subscription(createValidSubscription({ currency: 'EUR' }));
    assert.ok(badCurrency.validateSync()?.errors.currency);

    const badFreq = new Subscription(createValidSubscription({ frequency: 'hourly' }));
    assert.ok(badFreq.validateSync()?.errors.frequency);

    const badCat = new Subscription(createValidSubscription({ category: 'InvalidCat' }));
    assert.ok(badCat.validateSync()?.errors.category);

    const badStatus = new Subscription(createValidSubscription({ status: 'Paused' }));
    assert.ok(badStatus.validateSync()?.errors.status);
  });

  it('validates offer subdocument and rejects endDate earlier than startDate', () => {
    const validOffer = new Subscription(
      createValidSubscription({
        status: 'Introductory',
        offer: {
          type: 'introductoryPrice',
          startDate: new Date('2026-12-01'),
          endDate: new Date('2026-12-31'),
          price: 19.9,
          currency: 'ILS',
          frequency: 'monthly',
        },
      })
    );
    assert.equal(validOffer.validateSync(), undefined);

    const invalidDates = new Subscription(
      createValidSubscription({
        status: 'Trial',
        offer: {
          type: 'freeTrial',
          startDate: new Date('2026-12-15'),
          endDate: new Date('2026-12-10'),
        },
      })
    );
    assert.ok(invalidDates.validateSync()?.errors['offer.endDate']);
  });

  it('validates participants subdocuments with null or ObjectId userId', () => {
    const sub = new Subscription(
      createValidSubscription({
        participants: [
          {
            userId: new mongoose.Types.ObjectId(),
            email: '  OWNER@Example.COM ',
            invitationStatus: 'Accepted',
          },
          {
            userId: null,
            email: 'guest@example.com',
            invitationStatus: 'Pending',
          },
        ],
      })
    );

    assert.equal(sub.validateSync(), undefined);
    assert.equal(sub.participants[0].email, 'owner@example.com');
    assert.equal(sub.participants[0].paymentStatus, 'Unpaid');
    assert.equal(sub.participants[0].paidAt, null);
    assert.equal(sub.participants[1].userId, null);

    const badParticipant = new Subscription(
      createValidSubscription({
        participants: [
          {
            email: 'bad-email',
            invitationStatus: 'Pending',
          },
        ],
      })
    );
    assert.ok(badParticipant.validateSync()?.errors['participants.0.email']);
  });

  it('defines all 6 required indexes including 30-day TTL on canceledAt', () => {
    assert.equal(Subscription.collection.name, 'subscriptions');
    const indexes = Subscription.schema.indexes();
    assert.equal(indexes.length, 6);

    const ttlIndex = indexes.find(([fields]) => fields.canceledAt === 1);
    assert.ok(ttlIndex);
    assert.equal(ttlIndex[1].expireAfterSeconds, 2592000);
    assert.equal(ttlIndex[1].sparse, true);
  });
});