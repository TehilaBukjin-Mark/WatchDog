const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');

const { connectDatabase } = require('../../../src/config/db');
const env = require('../../../src/config/env');
const app = require('../../../src/app');
const User = require('../../../src/models/user.model');
const Subscription = require('../../../src/models/subscription.model');

const DATABASE_NAME = `watchdog_test_subs_api_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

const createToken = (userId) =>
  jwt.sign({ userId: String(userId) }, env.jwtSecret, { expiresIn: '1h' });

describe('Subscriptions API Integration Tests (/api/v1/subscriptions - Issue 3.1)', () => {
  let server;
  let baseUrl;
  let owner;
  let member;
  let outsider;
  let ownerToken;
  let memberToken;
  let outsiderToken;

  before(async () => {
    await connectDatabase(MONGO_URI);
    await Promise.all([User.init(), Subscription.init()]);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Subscription.deleteMany({})]);

    owner = await User.create({
      name: 'איילה ביטון',
      email: 'ayala@example.com',
      passwordHash: 'hashed_pw',
    });
    member = await User.create({
      name: 'דנה כהן',
      email: 'dana@example.com',
      passwordHash: 'hashed_pw',
    });
    outsider = await User.create({
      name: 'רועי לוי',
      email: 'roy@example.com',
      passwordHash: 'hashed_pw',
    });

    ownerToken = createToken(owner._id);
    memberToken = createToken(member._id);
    outsiderToken = createToken(outsider._id);
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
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

  it('POST creates personal, trial (durationDays with endDate: null), yearly installment, and shared subscriptions', async () => {
    const sharedRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Netflix',
        category: 'Streaming',
        price: 69.9,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-01-31T00:00:00.000Z',
        participantEmails: ['dana@example.com', 'guest@example.com'],
      }),
    });
    const sharedBody = await sharedRes.json();
    assert.equal(sharedRes.status, 201);
    assert.equal(sharedBody.success, true);
    assert.equal(sharedBody.data.isShared, true);
    assert.equal(sharedBody.data.acceptedParticipantsCount, 1);
    assert.equal(sharedBody.data.participants.length, 3);
    assert.equal(sharedBody.data.personalShare, 69.9);

    const trialRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Apple TV+',
        price: 34.9,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: new Date().toISOString(),
        offer: {
          type: 'freeTrial',
          durationDays: 14,
          endDate: null,
        },
      }),
    });
    const trialBody = await trialRes.json();
    assert.equal(trialRes.status, 201);
    assert.equal(trialBody.data.status, 'Trial');
    assert.ok(trialBody.data.offer.endDate);
    assert.equal(trialBody.data.totalActivePrice, 0);
    assert.equal(trialBody.data.currentMonthExpectedILS, 0);

    const yearlyRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'JetBrains All Products',
        category: 'Software',
        price: 120,
        currency: 'USD',
        frequency: 'yearly',
        installmentsCount: 12,
        originalBillingDate: '2026-06-15T00:00:00.000Z',
      }),
    });
    const yearlyBody = await yearlyRes.json();
    assert.equal(yearlyRes.status, 201);
    const expectedAnnualIls = Number((120 * env.usdToIlsRate).toFixed(2));
    assert.equal(yearlyBody.data.personalShareILS, expectedAnnualIls);
    assert.equal(
      yearlyBody.data.currentMonthExpectedILS,
      Number((expectedAnnualIls / 12).toFixed(2))
    );

    const invalidInstallmentsRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Invalid Annual Plan',
        price: 240,
        currency: 'ILS',
        frequency: 'yearly',
        installmentsCount: 15,
        originalBillingDate: '2026-06-15T00:00:00.000Z',
      }),
    });
    assert.equal(invalidInstallmentsRes.status, 400);
  });

  it('GET /subscriptions returns user subscriptions and accurate meta.summary (excluding future starts and counting expired trials)', async () => {
    await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Spotify',
        price: 10,
        currency: 'USD',
        frequency: 'monthly',
        originalBillingDate: '2026-03-10T00:00:00.000Z',
      }),
    });

    // Future subscription starting next year should not inflate current month summary
    const nextYearDate = new Date(Date.UTC(new Date().getUTCFullYear() + 1, 2, 10));
    await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Future Cloud',
        price: 50,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: nextYearDate.toISOString(),
      }),
    });

    const listRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const listBody = await listRes.json();

    assert.equal(listRes.status, 200);
    assert.equal(listBody.data.subscriptions.length, 2);
    assert.equal(
      listBody.meta.summary.totalExpectedILS,
      Number((10 * env.usdToIlsRate).toFixed(2))
    );
    assert.equal(listBody.meta.summary.exchangeRateUsdToIls, env.usdToIlsRate);
    assert.equal(listBody.meta.summary.counts.active, 2);
  });

  it('GET /subscriptions/:id allows Pending invited participant but blocks outsider with 403', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Disney+',
        price: 45,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-04-01T00:00:00.000Z',
        participantEmails: ['dana@example.com'],
      }),
    });
    const { data: created } = await createRes.json();

    const memberRes = await fetch(`${baseUrl}/api/v1/subscriptions/${created._id}`, {
      headers: { Authorization: `Bearer ${memberToken}` },
    });
    assert.equal(memberRes.status, 200);

    const outsiderRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${created._id}`,
      { headers: { Authorization: `Bearer ${outsiderToken}` } }
    );
    const outsiderBody = await outsiderRes.json();
    assert.equal(outsiderRes.status, 403);
    assert.equal(outsiderBody.error.code, 'FORBIDDEN');
  });

  it('PUT /subscriptions/:id updates details without ever overwriting participants or ownerUserId', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'YouTube Premium',
        price: 40,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-05-01T00:00:00.000Z',
        participantEmails: ['dana@example.com'],
      }),
    });
    const { data: created } = await createRes.json();

    const forbiddenPut = await fetch(
      `${baseUrl}/api/v1/subscriptions/${created._id}`,
      {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${memberToken}`,
        },
        body: JSON.stringify({ name: 'Hacked Name' }),
      }
    );
    assert.equal(forbiddenPut.status, 403);

    const putRes = await fetch(`${baseUrl}/api/v1/subscriptions/${created._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'YouTube Family',
        price: 50,
        participants: [],
        ownerUserId: String(outsider._id),
      }),
    });
    const putBody = await putRes.json();
    assert.equal(putRes.status, 200);
    assert.equal(putBody.data.name, 'YouTube Family');
    assert.equal(putBody.data.price, 50);
    assert.equal(putBody.data.ownerUserId, String(owner._id));
    assert.equal(putBody.data.participants.length, 2);
  });

  it('PATCH /subscriptions/:id/cancel marks status Canceled with canceledAt without deleting, and DELETE matches API contract response', async () => {
    const createRes = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'iCloud+',
        price: 11.9,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-02-10T00:00:00.000Z',
      }),
    });
    const { data: created } = await createRes.json();

    const cancelRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${created._id}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    const cancelBody = await cancelRes.json();
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelBody.data.status, 'Canceled');
    assert.ok(cancelBody.data.canceledAt);
    assert.equal(cancelBody.data.currentMonthExpectedILS, 0);

    const secondCancel = await fetch(
      `${baseUrl}/api/v1/subscriptions/${created._id}/cancel`,
      {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(secondCancel.status, 400);

    const stillInDb = await Subscription.findById(created._id);
    assert.ok(stillInDb);

    const deleteRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${created._id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    const deleteBody = await deleteRes.json();
    assert.equal(deleteRes.status, 200);
    assert.deepEqual(deleteBody, {
      success: true,
      message: 'המנוי נמחק בהצלחה',
    });
    assert.equal('data' in deleteBody, false);

    const deletedInDb = await Subscription.findById(created._id);
    assert.equal(deletedInDb, null);
  });
});