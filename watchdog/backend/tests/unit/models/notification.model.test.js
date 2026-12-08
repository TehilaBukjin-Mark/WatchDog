
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Notification = require('../../../src/models/notification.model');

function createValidNotification(overrides = {}) {
  return {
    userId: new mongoose.Types.ObjectId(),
    type: 'SubscriptionBilling',
    title: 'Upcoming payment',
    message: 'Your subscription payment is approaching',
    ...overrides,
  };
}

test('accepts a valid notification', () => {
  const notification = new Notification(
    createValidNotification()
  );

  assert.equal(notification.validateSync(), undefined);
});

test('sets default values correctly', () => {
  const notification = new Notification(
    createValidNotification()
  );

  assert.ok(notification._id);
  assert.equal(notification.emailSent, false);
  assert.equal(notification.relatedEntityId, null);
  assert.equal(notification.relatedEntityType, null);
  assert.equal(notification.dedupKey, undefined);
});

for (const field of [
  'userId',
  'type',
  'title',
  'message',
]) {
  for (const value of [undefined, null]) {
    test(`rejects ${field} with value ${value}`, () => {
      const notification = new Notification(
        createValidNotification({ [field]: value })
      );

      assert.ok(notification.validateSync()?.errors[field]);
    });
  }
}

test('rejects an invalid userId', () => {
  const notification = new Notification(
    createValidNotification({ userId: 'invalid-id' })
  );

  assert.ok(notification.validateSync()?.errors.userId);
});

for (const type of [
  'SubscriptionBilling',
  'OfferEnding',
  'WarrantyExpiring',
  'SharedInvite',
  'SharedUpdate',
]) {
  test(`accepts notification type ${type}`, () => {
    const notification = new Notification(
      createValidNotification({ type })
    );

    assert.equal(notification.validateSync(), undefined);
  });
}

test('rejects an unsupported notification type', () => {
  const notification = new Notification(
    createValidNotification({ type: 'InvalidType' })
  );

  assert.ok(notification.validateSync()?.errors.type);
});

for (const field of ['title', 'message']) {
  for (const value of ['', '   ']) {
    test(`rejects blank ${field}: ${JSON.stringify(value)}`, () => {
      const notification = new Notification(
        createValidNotification({ [field]: value })
      );

      assert.ok(notification.validateSync()?.errors[field]);
    });
  }
}

test('trims notification string fields', () => {
  const notification = new Notification(
    createValidNotification({
      title: '  Upcoming payment  ',
      message: '  Payment is approaching  ',
      dedupKey: '  billing-123  ',
    })
  );

  assert.equal(notification.title, 'Upcoming payment');
  assert.equal(notification.message, 'Payment is approaching');
  assert.equal(notification.dedupKey, 'billing-123');
});

for (const relatedEntityType of [
  'Subscription',
  'Product',
]) {
  test(`accepts related entity type ${relatedEntityType}`, () => {
    const notification = new Notification(
      createValidNotification({
        relatedEntityId: new mongoose.Types.ObjectId(),
        relatedEntityType,
      })
    );

    assert.equal(notification.validateSync(), undefined);
  });
}

test('rejects an invalid relatedEntityId', () => {
  const notification = new Notification(
    createValidNotification({
      relatedEntityId: 'invalid-id',
    })
  );

  assert.ok(
    notification.validateSync()?.errors.relatedEntityId
  );
});

test('rejects an unsupported relatedEntityType', () => {
  const notification = new Notification(
    createValidNotification({
      relatedEntityType: 'InvalidType',
    })
  );

  assert.ok(
    notification.validateSync()?.errors.relatedEntityType
  );
});

test('accepts a notification without a dedupKey', () => {
  const notification = new Notification(
    createValidNotification()
  );

  assert.equal(notification.validateSync(), undefined);
  assert.equal(notification.dedupKey, undefined);
  assert.equal(
    Object.hasOwn(notification.toObject(), 'dedupKey'),
    false
  );
});

test('accepts a valid dedupKey', () => {
  const notification = new Notification(
    createValidNotification({
      dedupKey: 'billing-user123-subscription456',
    })
  );

  assert.equal(notification.validateSync(), undefined);
});

for (const value of [null, '', '   ']) {
  test(`rejects invalid dedupKey: ${JSON.stringify(value)}`, () => {
    const notification = new Notification(
      createValidNotification({ dedupKey: value })
    );

    assert.ok(notification.validateSync()?.errors.dedupKey);
  });
}

for (const emailSent of [true, false]) {
  test(`accepts emailSent=${emailSent}`, () => {
    const notification = new Notification(
      createValidNotification({ emailSent })
    );

    assert.equal(notification.validateSync(), undefined);
    assert.equal(notification.emailSent, emailSent);
  });
}

for (const value of [null, 'invalid-boolean']) {
  test(`rejects invalid emailSent: ${value}`, () => {
    const notification = new Notification(
      createValidNotification({ emailSent: value })
    );

    assert.ok(notification.validateSync()?.errors.emailSent);
  });
}

test('rejects an invalid createdAt date', () => {
  const notification = new Notification(
    createValidNotification({ createdAt: 'invalid-date' })
  );

  assert.ok(notification.validateSync()?.errors.createdAt);
});

test('defines exactly three notification indexes', () => {
  assert.equal(Notification.schema.indexes().length, 3);
});

test('defines the user and creation date compound index', () => {
  const index = Notification.schema.indexes().find(
    ([fields]) =>
      fields.userId === 1 && fields.createdAt === -1
  );

  assert.ok(index);
  assert.deepEqual(index[0], {
    userId: 1,
    createdAt: -1,
  });
});

test('defines a unique sparse dedupKey index', () => {
  const index = Notification.schema.indexes().find(
    ([fields]) => fields.dedupKey === 1
  );

  assert.ok(index);
  assert.deepEqual(index[0], { dedupKey: 1 });
  assert.equal(index[1].unique, true);
  assert.equal(index[1].sparse, true);
});

test('defines a TTL index of exactly seven days', () => {
  const index = Notification.schema.indexes().find(
    ([fields]) => fields.createdAt === 1
  );

  assert.ok(index);
  assert.deepEqual(index[0], { createdAt: 1 });
  assert.equal(index[1].expireAfterSeconds, 604800);
});

test('references the User model', () => {
  assert.equal(
    Notification.schema.path('userId').options.ref,
    'User'
  );
});

test('enables only the createdAt timestamp', () => {
  assert.equal(
    Notification.schema.options.timestamps.createdAt,
    true
  );

  assert.equal(
    Notification.schema.options.timestamps.updatedAt,
    false
  );

  assert.ok(Notification.schema.path('createdAt'));
  assert.equal(
    Notification.schema.path('updatedAt'),
    undefined
  );
});

test('uses the notifications collection', () => {
  assert.equal(
    Notification.collection.name,
    'notifications'
  );
});

test('rejects relatedEntityId without relatedEntityType', () => {
  const notification = new Notification(
    createValidNotification({
      relatedEntityId: new mongoose.Types.ObjectId(),
    })
  );

  assert.ok(
    notification.validateSync()?.errors.relatedEntityType
  );
});

test('rejects relatedEntityType without relatedEntityId', () => {
  const notification = new Notification(
    createValidNotification({
      relatedEntityType: 'Product',
    })
  );

  assert.ok(
    notification.validateSync()?.errors.relatedEntityId
  );
});

test('accepts both related entity fields as null', () => {
  const notification = new Notification(
    createValidNotification({
      relatedEntityId: null,
      relatedEntityType: null,
    })
  );

  assert.equal(notification.validateSync(), undefined);
});