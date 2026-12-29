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
const Notification = require('../../../src/models/notification.model');
const emailService = require('../../../src/services-shared/email.service');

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
  const originalSendEmail = emailService.sendEmail;

  before(async () => {
    await connectDatabase(MONGO_URI);
    await Promise.all([User.init(), Subscription.init(), Notification.init()]);

    // Shared subscription operations now dispatch notifications (Issue 4.2).
    // Keep real notification persistence, but prevent external SMTP calls.
    emailService.sendEmail = async () => ({});

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    assert.equal(mongoose.connection.name, DATABASE_NAME);
    await Promise.all([
      User.deleteMany({}),
      Subscription.deleteMany({}),
      Notification.deleteMany({}),
    ]);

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
    emailService.sendEmail = originalSendEmail;
    try {
      if (server) {
        await new Promise((resolve) => server.close(resolve));
      }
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
      message: 'Subscription deleted successfully',
    });
    assert.equal('data' in deleteBody, false);

    const hiddenInDb = await Subscription.findById(created._id);
    assert.ok(hiddenInDb);
    assert.equal(hiddenInDb.status, 'Canceled');
    assert.equal(
      hiddenInDb.canceledAt.toISOString(),
      stillInDb.canceledAt.toISOString()
    );
    assert.deepEqual(
      hiddenInDb.hiddenForUserIds.map(String),
      [String(stillInDb.ownerUserId)]
    );

    const detailsRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${created._id}`,
      {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(detailsRes.status, 404);

    const listRes = await fetch(
      `${baseUrl}/api/v1/subscriptions`,
      {
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    assert.ok(
      !listBody.data.subscriptions.some(
        (subscription) => subscription._id === created._id
      )
    );
  });

  // Billing date regressions (Issue 5.1).
  it('POST persists the UTC start day for a subscription beginning in the future', async () => {
    const year = new Date().getUTCFullYear() + 1;
    const originalBillingDate = `${year}-02-01T01:00:00+02:00`;
    const expectedNextDate = `${year}-01-31T00:00:00.000Z`;

    const response = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Future Monthly Subscription',
        price: 30,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate,
      }),
    });

    const body = await response.json();
    assert.equal(response.status, 201);
    assert.equal(body.data.nextBillingDate, expectedNextDate);

    const stored = await Subscription.findById(body.data._id);
    assert.ok(stored);
    assert.equal(stored.originalBillingDate.toISOString(), new Date(originalBillingDate).toISOString());
    assert.equal(stored.nextBillingDate.toISOString(), expectedNextDate);
  });

  it('stores February 29 when creating a monthly subscription anchored to January 31', async () => {
    // Supply a fixed clock to the service while using the real repository and MongoDB.
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Leap Year Monthly Subscription',
        price: 30,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2024-01-31T00:00:00.000Z',
      },
      new Date('2024-01-31T13:30:00.000Z')
    );

    assert.equal(new Date(created.nextBillingDate).toISOString(), '2024-02-29T00:00:00.000Z');
    const stored = await Subscription.findById(created._id);
    assert.ok(stored);
    assert.equal(stored.originalBillingDate.toISOString(), '2024-01-31T00:00:00.000Z');
    assert.equal(stored.nextBillingDate.toISOString(), '2024-02-29T00:00:00.000Z');
  });

  it('recalculates and persists the billing date when the billing frequency changes', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const now = new Date('2026-04-30T12:00:00.000Z');
    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Subscription Changing Frequency',
        price: 120,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-01-31T00:00:00.000Z',
      },
      now
    );
    assert.equal(new Date(created.nextBillingDate).toISOString(), '2026-05-31T00:00:00.000Z');

    const updated = await subscriptionService.updateSubscription(
      created._id,
      String(owner._id),
      { frequency: 'yearly' },
      now
    );

    assert.equal(updated.frequency, 'yearly');
    assert.equal(new Date(updated.nextBillingDate).toISOString(), '2027-01-31T00:00:00.000Z');

    const stored = await Subscription.findById(created._id);
    assert.ok(stored);
    assert.equal(stored.frequency, 'yearly');
    assert.equal(stored.originalBillingDate.toISOString(), '2026-01-31T00:00:00.000Z');
    assert.equal(stored.nextBillingDate.toISOString(), '2027-01-31T00:00:00.000Z');
  });


  // Offer and installment regressions (Issue 5.1).
  it('persists the calculated trial end date and transitions to Active at the exact boundary', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const { processExpiredOffers } = require('../../../src/jobs/scheduler');
    const start = new Date('2024-01-31T00:00:00.000Z');
    const end = new Date('2024-03-01T00:00:00.000Z');
    const beforeEnd = new Date(end.getTime() - 1);

    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Trial Across Leap February',
        price: 45,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: start.toISOString(),
        offer: { type: 'freeTrial', durationDays: 30 },
      },
      start
    );

    assert.equal(created.status, 'Trial');
    assert.equal(created.totalActivePrice, 0);
    const stored = await Subscription.findById(created._id);
    assert.equal(stored.offer.startDate.toISOString(), start.toISOString());
    assert.equal(stored.offer.endDate.toISOString(), end.toISOString());
    assert.equal(stored.nextBillingDate.toISOString(), end.toISOString());

    const earlyRun = await processExpiredOffers(beforeEnd);
    assert.equal(earlyRun.transitioned, 0);
    const stillTrial = await subscriptionService.getSubscriptionById(created._id, String(owner._id), beforeEnd);
    assert.equal(stillTrial.status, 'Trial');
    assert.equal(stillTrial.totalActivePrice, 0);

    const atEnd = await subscriptionService.getSubscriptionById(created._id, String(owner._id), end);
    assert.equal(atEnd.totalActivePrice, 45);

    const transition = await processExpiredOffers(end);
    assert.equal(transition.transitioned, 1);
    const active = await Subscription.findById(created._id);
    assert.equal(active.status, 'Active');
    assert.equal(active.offer, null);
    assert.equal(active.price, 45);
    assert.equal(active.currency, 'ILS');
    assert.equal(active.frequency, 'monthly');

    const repeated = await processExpiredOffers(end);
    assert.equal(repeated.transitioned, 0);
  });

  it('restores regular price, currency and yearly billing when an introductory offer expires', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const { processExpiredOffers } = require('../../../src/jobs/scheduler');
    const now = new Date('2026-11-10T00:00:00.000Z');
    const end = new Date('2026-11-12T00:00:00.000Z');
    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Weekly Intro to Annual Plan',
        price: 360,
        currency: 'ILS',
        frequency: 'yearly',
        installmentsCount: 12,
        originalBillingDate: '2026-11-01T00:00:00.000Z',
        offer: {
          type: 'introductoryPrice',
          endDate: end.toISOString(),
          price: 5,
          currency: 'USD',
          frequency: 'weekly',
        },
      },
      now
    );

    assert.equal(created.status, 'Introductory');
    assert.equal(created.totalActivePrice, 5);
    assert.equal(created.frequency, 'yearly');
    assert.equal(created.offer.currency, 'USD');
    assert.equal(created.offer.frequency, 'weekly');
    assert.equal(new Date(created.nextBillingDate).toISOString(), '2026-11-15T00:00:00.000Z');

    const transition = await processExpiredOffers(end);
    assert.equal(transition.transitioned, 1);
    const active = await subscriptionService.getSubscriptionById(created._id, String(owner._id), end);
    assert.equal(active.status, 'Active');
    assert.equal(active.offer, null);
    assert.equal(active.totalActivePrice, 360);
    assert.equal(active.currency, 'ILS');
    assert.equal(active.frequency, 'yearly');
    assert.equal(active.installmentsCount, 12);
    assert.equal(new Date(active.nextBillingDate).toISOString(), '2027-11-01T00:00:00.000Z');

    const stored = await Subscription.findById(created._id);
    assert.equal(stored.status, 'Active');
    assert.equal(stored.nextBillingDate.toISOString(), '2027-11-01T00:00:00.000Z');
  });

  it('persists an annual six-installment plan and calculates expenses in its payment months only', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Annual Six Installments',
        price: 360,
        currency: 'ILS',
        frequency: 'yearly',
        installmentsCount: 6,
        originalBillingDate: '2026-11-01T00:00:00.000Z',
      },
      new Date('2026-11-10T00:00:00.000Z')
    );
    assert.equal(created.frequency, 'yearly');
    assert.equal(created.installmentsCount, 6);
    assert.equal(created.personalShareILS, 360);
    assert.equal(created.currentMonthExpectedILS, 60);

    const stored = await Subscription.findById(created._id);
    assert.equal(stored.frequency, 'yearly');
    assert.equal(stored.installmentsCount, 6);
    assert.equal(stored.price, 360);

    for (const [day, expected] of [
      ['2027-04-15', 60],
      ['2027-05-15', 0],
      ['2027-11-15', 60],
    ]) {
      const view = await subscriptionService.getSubscriptionById(
        created._id, String(owner._id), new Date(day)
      );
      assert.equal(view.currentMonthExpectedILS, expected, day);
    }
  });

  it('POST rejects invalid offer dates and installments without creating subscriptions', async () => {
    const base = {
      name: 'Invalid Subscription',
      price: 40,
      currency: 'ILS',
      frequency: 'monthly',
      originalBillingDate: '2026-11-01T00:00:00.000Z',
    };
    const invalidPayloads = [
      { ...base, installmentsCount: 2 },
      { ...base, frequency: 'yearly', installmentsCount: 0 },
      {
        ...base,
        offer: {
          type: 'freeTrial',
          startDate: '2026-11-10T00:00:00.000Z',
          endDate: '2026-11-09T00:00:00.000Z',
        },
      },
      { ...base, offer: { type: 'freeTrial' } },
      { ...base, offer: { type: 'introductoryPrice', durationDays: 14 } },
    ];

    for (const payload of invalidPayloads) {
      const response = await fetch(`${baseUrl}/api/v1/subscriptions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify(payload),
      });
      const body = await response.json();
      assert.equal(response.status, 400, JSON.stringify(payload));
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    }

    assert.equal(await Subscription.countDocuments({ ownerUserId: owner._id }), 0);
  });

  it('removes an offer and recalculates billing when a subscription is edited to regular terms', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const now = new Date('2026-11-10T00:00:00.000Z');
    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Trial Removed by Owner',
        price: 50,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-11-01T00:00:00.000Z',
        offer: { type: 'freeTrial', durationDays: 14 },
      },
      now
    );
    assert.equal(created.status, 'Trial');
    assert.equal(new Date(created.nextBillingDate).toISOString(), '2026-11-15T00:00:00.000Z');

    const updated = await subscriptionService.updateSubscription(
      created._id, String(owner._id), { offer: null }, now
    );

    assert.equal(updated.status, 'Active');
    assert.equal(updated.offer, null);
    assert.equal(updated.totalActivePrice, 50);
    assert.equal(new Date(updated.nextBillingDate).toISOString(), '2026-12-01T00:00:00.000Z');
    const stored = await Subscription.findById(created._id);
    assert.equal(stored.status, 'Active');
    assert.equal(stored.offer, null);
    assert.equal(stored.nextBillingDate.toISOString(), '2026-12-01T00:00:00.000Z');
  });


  // Currency and monthly summary regressions (Issue 5.1).
  it('GET returns an empty monthly summary with zero status counters', async () => {
    const response = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const body = await response.json();

    assert.equal(response.status, 200);
    assert.deepEqual(body.data.subscriptions, []);
    assert.deepEqual(body.meta.summary, {
      month: new Date().toISOString().slice(0, 7),
      monthStart: new Date().toISOString().slice(0, 7) + '-01',
      monthEnd: new Date(Date.UTC(
        new Date().getUTCFullYear(),
        new Date().getUTCMonth() + 1, 0
      )).toISOString().slice(0, 10),
      asOfDate: new Date().toISOString().slice(0, 10),
      paidThroughTodayILS: 0,
      remainingThisMonthILS: 0,
      totalExpectedILS: 0,
      exchangeRateUsdToIls: env.usdToIlsRate,
      counts: { active: 0, trial: 0, introductory: 0, canceled: 0 },
    });
  });

  it('GET aggregates mixed currencies and offers, and ignores subscriptions without accepted participation', async (t) => {
    const originalRate = env.usdToIlsRate;
    env.usdToIlsRate = 4;
    t.after(() => { env.usdToIlsRate = originalRate; });

    const now = new Date();
    const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
    const base = {
      ownerUserId: owner._id,
      category: 'Software',
      price: 30,
      currency: 'ILS',
      frequency: 'monthly',
      installmentsCount: 1,
      originalBillingDate: firstDay,
      nextBillingDate: nextMonth,
      status: 'Active',
      offer: null,
      participants: [],
    };
    await Subscription.create([
      { ...base, name: 'Monthly ILS' },
      { ...base, name: 'Monthly USD', price: 10, currency: 'USD' },
      {
        ...base, name: 'Trial', status: 'Trial',
        offer: {
          type: 'freeTrial', startDate: firstDay, endDate: nextMonth,
          price: 0, currency: 'ILS', frequency: 'monthly',
        },
      },
      {
        ...base, name: 'Intro', status: 'Introductory',
        offer: {
          type: 'introductoryPrice', startDate: firstDay, endDate: nextMonth,
          price: 5, currency: 'USD', frequency: 'monthly',
        },
      },
      { ...base, name: 'Canceled', price: 100, status: 'Canceled', canceledAt: now },
      { ...base, name: 'Future', originalBillingDate: nextMonth, nextBillingDate: nextMonth },
      {
        ...base, ownerUserId: member._id, name: 'Shared USD', price: 12, currency: 'USD',
        participants: [
          { userId: member._id, email: member.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
          { userId: owner._id, email: owner.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
          { userId: outsider._id, email: outsider.email, invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
        ],
      },
      { ...base, ownerUserId: outsider._id, name: 'Unrelated', price: 500 },
    ]);

    const response = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.subscriptions.length, 7);
    assert.deepEqual(Object.fromEntries(body.data.subscriptions.map((sub) => [
      sub.name, sub.currentMonthExpectedILS,
    ])), {
      'Monthly ILS': 30,
      'Monthly USD': 40,
      Trial: 0,
      Intro: 20,
      Canceled: 0,
      Future: 0,
      'Shared USD': 24,
    });
    assert.deepEqual(body.meta.summary, {
      month: firstDay.toISOString().slice(0, 7),
      monthStart: firstDay.toISOString().slice(0, 10),
      monthEnd: new Date(
        nextMonth.getTime() - 1
      ).toISOString().slice(0, 10),
      asOfDate: now.toISOString().slice(0, 10),
      paidThroughTodayILS: 114,
      remainingThisMonthILS: 0,
      totalExpectedILS: 114,
      exchangeRateUsdToIls: 4,
      counts: { active: 4, trial: 1, introductory: 1, canceled: 1 },
    });

    const outsiderResponse = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      headers: { Authorization: `Bearer ${outsiderToken}` },
    });
    const outsiderBody = await outsiderResponse.json();
    assert.equal(outsiderResponse.status, 200);
    assert.deepEqual(outsiderBody.data.subscriptions.map((sub) => sub.name), ['Unrelated']);
    assert.equal(outsiderBody.meta.summary.totalExpectedILS, 500);
  });

  it('POST and GET expose a correctly rounded USD amount without changing the stored currency', async (t) => {
    const originalRate = env.usdToIlsRate;
    env.usdToIlsRate = 3.65;
    t.after(() => { env.usdToIlsRate = originalRate; });

    const now = new Date();
    const firstDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const response = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Half Agora USD',
        price: 0.70,
        currency: 'USD',
        frequency: 'monthly',
        originalBillingDate: firstDay.toISOString(),
      }),
    });
    const created = await response.json();
    assert.equal(response.status, 201);
    assert.equal(created.data.price, 0.70);
    assert.equal(created.data.currency, 'USD');
    assert.equal(created.data.personalShareILS, 2.56);
    assert.equal(created.data.currentMonthExpectedILS, 2.56);

    const stored = await Subscription.findById(created.data._id);
    assert.equal(stored.price, 0.70);
    assert.equal(stored.currency, 'USD');

    const listResponse = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    const list = await listResponse.json();
    assert.equal(listResponse.status, 200);
    assert.equal(list.meta.summary.totalExpectedILS, 2.56);
    assert.equal(list.meta.summary.exchangeRateUsdToIls, 3.65);
  });


  // Subscription authorization regressions (Issue 5.1).
  it('returns 401 for unauthenticated or invalid-token requests to every subscription endpoint', async () => {
    const id = new mongoose.Types.ObjectId().toString();
    const operations = [
      ['GET', '/subscriptions'],
      ['POST', '/subscriptions', {
        name: 'Unauthorized Subscription',
        price: 40,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-11-01T00:00:00.000Z',
      }],
      ['GET', `/subscriptions/${id}`],
      ['PUT', `/subscriptions/${id}`, { name: 'Unauthorized Edit' }],
      ['PATCH', `/subscriptions/${id}/cancel`],
      ['DELETE', `/subscriptions/${id}`],
    ];

    for (const [method, path, payload] of operations) {
      for (const token of [undefined, 'not-a-valid-jwt']) {
        const response = await fetch(`${baseUrl}/api/v1${path}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            ...(token && { Authorization: `Bearer ${token}` }),
          },
          ...(payload && { body: JSON.stringify(payload) }),
        });
        const body = await response.json();
        assert.equal(response.status, 401, `${method} ${path}`);
        assert.equal(body.error.code, 'UNAUTHORIZED');
      }
    }
    assert.equal(await Subscription.countDocuments({}), 0);
  });

  it('returns 400 for malformed IDs and 404 for missing subscriptions after authentication', async () => {
    const missing = new mongoose.Types.ObjectId().toString();

    for (const [id, status, code] of [
      ['not-an-object-id', 400, 'VALIDATION_ERROR'],
      [missing, 404, 'RESOURCE_NOT_FOUND'],
    ]) {
      const operations = [
        ['GET', `/subscriptions/${id}`],
        ['PUT', `/subscriptions/${id}`, { name: 'Changed Name' }],
        ['PATCH', `/subscriptions/${id}/cancel`],
        ['DELETE', `/subscriptions/${id}`],
      ];
      for (const [method, path, payload] of operations) {
        const response = await fetch(`${baseUrl}/api/v1${path}`, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${ownerToken}`,
          },
          ...(payload && { body: JSON.stringify(payload) }),
        });
        const body = await response.json();
        assert.equal(response.status, status, `${method} ${path}`);
        assert.equal(body.error.code, code);
      }
    }
  });

  it('allows owner and participants to read but prevents all non-owners from modifying a shared subscription', async () => {
    const pendingUser = await User.create({
      name: 'Pending Member',
      email: 'pending.permissions@example.com',
      passwordHash: 'hashed_pw',
    });
    const pendingToken = createToken(pendingUser._id);
    const sub = await Subscription.create({
      ownerUserId: owner._id,
      name: 'Protected Shared Subscription',
      category: 'Software',
      price: 60,
      currency: 'ILS',
      frequency: 'monthly',
      originalBillingDate: new Date('2026-11-01T00:00:00.000Z'),
      nextBillingDate: new Date('2026-12-01T00:00:00.000Z'),
      status: 'Active',
      participants: [
        { userId: owner._id, email: owner.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: member._id, email: member.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: pendingUser._id, email: pendingUser.email, invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
      ],
    });
    const url = `${baseUrl}/api/v1/subscriptions/${sub._id}`;

    for (const token of [ownerToken, memberToken, pendingToken]) {
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const body = await response.json();
      assert.equal(response.status, 200);
      assert.equal(body.data._id, String(sub._id));
    }

    const forbiddenRead = await fetch(url, { headers: { Authorization: `Bearer ${outsiderToken}` } });
    assert.equal(forbiddenRead.status, 403);
    assert.equal((await forbiddenRead.json()).error.code, 'FORBIDDEN');

    for (const token of [memberToken, pendingToken, outsiderToken]) {
      for (const [method, destination, payload] of [
        ['PUT', url, { name: 'Unauthorized Rename', price: 1 }],
        ['PATCH', `${url}/cancel`],
        ['DELETE', url],
      ]) {
        const response = await fetch(destination, {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          ...(payload && { body: JSON.stringify(payload) }),
        });
        const body = await response.json();
        assert.equal(response.status, 403, method);
        assert.equal(body.error.code, 'NOT_SUBSCRIPTION_OWNER');
      }
    }

    const stored = await Subscription.findById(sub._id);
    assert.ok(stored);
    assert.equal(stored.name, 'Protected Shared Subscription');
    assert.equal(stored.price, 60);
    assert.equal(stored.status, 'Active');
    assert.equal(stored.canceledAt, null);
    assert.equal(stored.participants.length, 3);
    assert.equal(String(stored.ownerUserId), String(owner._id));
  });

  it('prevents edits to canceled subscriptions and preserves the cancellation date', async () => {
    const now = new Date();
    const sub = await Subscription.create({
      ownerUserId: owner._id,
      name: 'Canceled Subscription',
      category: 'Software',
      price: 60,
      currency: 'ILS',
      frequency: 'monthly',
      originalBillingDate: now,
      nextBillingDate: now,
      status: 'Canceled',
      canceledAt: now,
      participants: [],
    });

    const response = await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ name: 'Reactivated', status: 'Active' }),
    });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.error.code, 'BUSINESS_RULE_VIOLATION');

    const stored = await Subscription.findById(sub._id);
    assert.equal(stored.name, 'Canceled Subscription');
    assert.equal(stored.status, 'Canceled');
    assert.equal(stored.canceledAt.toISOString(), now.toISOString());
  });

  it('ignores attempts to overwrite server-managed billing or cancellation fields in PUT', async () => {
    const originalBillingDate = new Date('2026-11-01T00:00:00.000Z');
    const nextBillingDate = new Date('2026-12-01T00:00:00.000Z');
    const sub = await Subscription.create({
      ownerUserId: owner._id,
      name: 'Original Name',
      category: 'Software',
      price: 60,
      currency: 'ILS',
      frequency: 'monthly',
      originalBillingDate,
      nextBillingDate,
      status: 'Active',
      participants: [],
    });

    const response = await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Allowed Name Change',
        status: 'Canceled',
        canceledAt: new Date().toISOString(),
        nextBillingDate: '2099-01-01T00:00:00.000Z',
        ownerUserId: String(outsider._id),
      }),
    });
    const body = await response.json();
    assert.equal(response.status, 200);
    assert.equal(body.data.name, 'Allowed Name Change');

    const stored = await Subscription.findById(sub._id);
    assert.equal(stored.status, 'Active');
    assert.equal(stored.canceledAt, null);
    assert.equal(stored.nextBillingDate.toISOString(), nextBillingDate.toISOString());
    assert.equal(String(stored.ownerUserId), String(owner._id));
  });


  // Full-month expense regressions (Issue 5.1).
  it('preserves annual and biennial expenses in the billing month after the real scheduler rolls over both dates', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const { processBillingRollover } = require('../../../src/jobs/scheduler');
    const now = new Date('2026-12-17T12:00:00.000Z');
    const base = {
      ownerUserId: owner._id,
      category: 'Software',
      currency: 'ILS',
      installmentsCount: 1,
      nextBillingDate: new Date('2026-12-01T00:00:00.000Z'),
      status: 'Active',
      participants: [],
    };
    const [annual, biennial] = await Subscription.create([
      {
        ...base,
        name: 'Annual Rollover',
        price: 600,
        frequency: 'yearly',
        originalBillingDate: new Date('2025-12-01T00:00:00.000Z'),
      },
      {
        ...base,
        name: 'Biennial Rollover',
        price: 300,
        frequency: 'biennial',
        originalBillingDate: new Date('2024-12-01T00:00:00.000Z'),
      },
    ]);

    const before = await subscriptionService.listSubscriptions(String(owner._id), {}, now);
    assert.equal(before.summary.totalExpectedILS, 900);
    const rollover = await processBillingRollover(now);
    assert.equal(rollover.rolledOver, 2);

    const storedAnnual = await Subscription.findById(annual._id);
    const storedBiennial = await Subscription.findById(biennial._id);
    assert.equal(storedAnnual.nextBillingDate.toISOString(), '2027-12-01T00:00:00.000Z');
    assert.equal(storedBiennial.nextBillingDate.toISOString(), '2028-12-01T00:00:00.000Z');

    const after = await subscriptionService.listSubscriptions(String(owner._id), {}, now);
    assert.equal(after.summary.month, '2026-12');
    assert.equal(after.summary.totalExpectedILS, before.summary.totalExpectedILS);
    assert.deepEqual(Object.fromEntries(after.subscriptions.map((sub) => [
      sub.name, sub.currentMonthExpectedILS,
    ])), { 'Annual Rollover': 600, 'Biennial Rollover': 300 });

    const january = await subscriptionService.listSubscriptions(
      String(owner._id), {}, new Date('2027-01-01T00:00:00.000Z')
    );
    assert.equal(january.summary.totalExpectedILS, 0);
  });

  it('includes an annual subscription created after its billing day in the same month', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const now = new Date('2026-12-17T12:00:00.000Z');
    const created = await subscriptionService.createSubscription(
      String(owner._id),
      {
        name: 'Annual Subscription Added Later',
        price: 600,
        currency: 'ILS',
        frequency: 'yearly',
        originalBillingDate: '2026-12-01T00:00:00.000Z',
      },
      now
    );

    assert.equal(new Date(created.nextBillingDate).toISOString(), '2027-12-01T00:00:00.000Z');
    assert.equal(created.currentMonthExpectedILS, 600);
    const list = await subscriptionService.listSubscriptions(String(owner._id), {}, now);
    assert.equal(list.summary.totalExpectedILS, 600);
  });

});