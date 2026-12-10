const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const { connectDatabase } = require('../../../src/config/db');
const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');

const DATABASE_NAME = `watchdog_test_subscription_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

before(async () => {
  await connectDatabase(MONGO_URI);
  await Promise.all([User.init(), Subscription.init()]);
});

after(async () => {
  try {
    if (
      mongoose.connection.readyState === 1 &&
      mongoose.connection.name === DATABASE_NAME
    ) {
      await mongoose.connection.dropDatabase();
    }
  } finally {
    await mongoose.disconnect();
  }
});

test('creates shared subscription and populates registered participants.userId', async () => {
  const owner = await User.create({
    name: 'איילה ביטון',
    email: 'ayala.sub@example.com',
    passwordHash: 'hash1',
  });
  const member = await User.create({
    name: 'דנה כהן',
    email: 'dana.sub@example.com',
    passwordHash: 'hash2',
  });

  const sub = await Subscription.create({
    ownerUserId: owner._id,
    name: 'Spotify Family',
    category: 'Music',
    price: 39.9,
    currency: 'ILS',
    frequency: 'monthly',
    originalBillingDate: new Date('2026-01-10T00:00:00.000Z'),
    nextBillingDate: new Date('2026-12-10T00:00:00.000Z'),
    participants: [
      { userId: owner._id, email: owner.email, invitationStatus: 'Accepted' },
      { userId: member._id, email: member.email, invitationStatus: 'Pending' },
      { userId: null, email: 'unregistered@example.com', invitationStatus: 'Pending' },
    ],
  });

  const populated = await Subscription.findById(sub._id).populate(
    'participants.userId',
    'name email'
  );

  assert.equal(populated.participants.length, 3);
  assert.equal(populated.participants[0].userId.name, 'איילה ביטון');
  assert.equal(populated.participants[1].userId.name, 'דנה כהן');
  assert.equal(populated.participants[2].userId, null);
});

test('enforces validators on atomic array updates', async () => {
  const ownerId = new mongoose.Types.ObjectId();
  const sub = await Subscription.create({
    ownerUserId: ownerId,
    name: 'iCloud+',
    price: 11.9,
    currency: 'ILS',
    originalBillingDate: new Date('2026-02-01'),
    nextBillingDate: new Date('2026-12-01'),
    participants: [
      { userId: ownerId, email: 'owner@example.com', invitationStatus: 'Accepted' },
    ],
  });

  await assert.rejects(
    Subscription.findByIdAndUpdate(
      sub._id,
      {
        $push: {
          participants: {
            email: 'bad-email-format',
            invitationStatus: 'Pending',
          },
        },
      },
      { new: true, runValidators: true }
    ),
    { name: 'ValidationError' }
  );
});

test('creates all 6 custom indexes including 30-day TTL on canceledAt in MongoDB', async () => {
  const indexes = await Subscription.collection.indexes();
  const customIndexes = indexes.filter((idx) => idx.name !== '_id_');
  assert.equal(customIndexes.length, 6);

  const ttlIndex = customIndexes.find((idx) => idx.key.canceledAt === 1);
  assert.ok(ttlIndex);
  assert.equal(ttlIndex.expireAfterSeconds, 2592000);
  assert.equal(ttlIndex.sparse, true);
});