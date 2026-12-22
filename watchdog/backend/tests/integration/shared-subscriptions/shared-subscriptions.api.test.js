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

const DATABASE_NAME = `watchdog_test_shared_subs_${randomUUID()}`;
const MONGO_URI = `mongodb://localhost:27017/${DATABASE_NAME}`;

const createToken = (userId) =>
  jwt.sign({ userId: String(userId) }, env.jwtSecret, { expiresIn: '1h' });

describe('Shared Subscriptions API Integration Tests (/api/v1/subscriptions/:id/participants - Issue 3.2)', () => {
  let server;
  let baseUrl;
  let owner;
  let dana;
  let noa;
  let outsider;
  let ownerToken;
  let danaToken;
  let noaToken;
  let outsiderToken;
  const originalSendEmail = emailService.sendEmail;

  before(async () => {
    // Keep real notification persistence, but never send mail from this API suite.
    emailService.sendEmail = async () => ({});
    await connectDatabase(MONGO_URI);
    await Promise.all([User.init(), Subscription.init(), Notification.init()]);

    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        baseUrl = `http://127.0.0.1:${server.address().port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    await Promise.all([User.deleteMany({}), Subscription.deleteMany({}), Notification.deleteMany({})]);

    owner = await User.create({
      name: 'איילה ביטון',
      email: 'ayala@example.com',
      passwordHash: 'hashed_pw',
    });
    dana = await User.create({
      name: 'דנה כהן',
      email: 'dana@example.com',
      passwordHash: 'hashed_pw',
    });
    noa = await User.create({
      name: 'נועה לוי',
      email: 'noa@example.com',
      passwordHash: 'hashed_pw',
    });
    outsider = await User.create({
      name: 'רועי מזרחי',
      email: 'roy@example.com',
      passwordHash: 'hashed_pw',
    });

    ownerToken = createToken(owner._id);
    danaToken = createToken(dana._id);
    noaToken = createToken(noa._id);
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

  const createBaseSubscription = async (participantEmails = []) => {
    const res = await fetch(`${baseUrl}/api/v1/subscriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        name: 'Netflix 4K',
        category: 'Streaming',
        price: 100,
        currency: 'ILS',
        frequency: 'monthly',
        originalBillingDate: '2026-01-31T00:00:00.000Z',
        participantEmails,
      }),
    });
    const body = await res.json();
    return body.data;
  };

  const subscriptionRequest = (id, token, method = 'GET', suffix = '', body) =>
    fetch(`${baseUrl}/api/v1/subscriptions/${id}${suffix}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const createAcceptedSharedSubscription = async () => {
    const sub = await createBaseSubscription([
      'dana@example.com',
      'noa@example.com',
    ]);

    for (const token of [danaToken, noaToken]) {
      const response = await subscriptionRequest(
        sub._id, token, 'PATCH', '/participants/invitation',
        { action: 'accept' }
      );
      assert.equal(response.status, 200);
    }

    return sub;
  };

  it('Owner deletion cancels an active shared subscription and hides it only for the owner', async () => {
    const sub = await createAcceptedSharedSubscription();

    const response = await subscriptionRequest(
      sub._id, ownerToken, 'DELETE'
    );
    assert.equal(response.status, 200);

    const stored = await Subscription.findById(sub._id);
    assert.ok(stored);
    assert.equal(stored.status, 'Canceled');
    assert.ok(stored.canceledAt);
    assert.equal(stored.participants.length, 3);
    assert.deepEqual(
      stored.hiddenForUserIds.map(String),
      [String(owner._id)]
    );

    assert.equal(
      (await subscriptionRequest(sub._id, ownerToken)).status,
      404
    );

    for (const token of [danaToken, noaToken]) {
      const details = await subscriptionRequest(sub._id, token);
      assert.equal(details.status, 200);
      const body = await details.json();
      assert.equal(body.data.status, 'Canceled');
      assert.equal(body.data.acceptedParticipantsCount, 3);
    }

    const notifications = await Notification.find({
      relatedEntityId: sub._id,
      title: 'Shared subscription canceled',
    });

    assert.deepEqual(
      notifications.map((n) => String(n.userId)).sort(),
      [String(dana._id), String(noa._id)].sort()
    );
  });

  it('Deleting a canceled shared subscription preserves participants, shares and the original cancellation date', async () => {
    const sub = await createAcceptedSharedSubscription();

    const cancel = await subscriptionRequest(
      sub._id, ownerToken, 'PATCH', '/cancel'
    );
    assert.equal(cancel.status, 200);

    const before = await Subscription.findById(sub._id).lean();
    const beforeDetails = await subscriptionRequest(sub._id, noaToken);
    assert.equal(beforeDetails.status, 200);
    const beforeBody = await beforeDetails.json();

    for (const token of [danaToken, ownerToken]) {
      const response = await subscriptionRequest(
        sub._id, token, 'DELETE'
      );
      assert.equal(response.status, 200);

      assert.equal(
        (await subscriptionRequest(sub._id, token)).status,
        404
      );

      const list = await fetch(`${baseUrl}/api/v1/subscriptions`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(list.status, 200);
      const listBody = await list.json();
      assert.ok(
        !listBody.data.subscriptions.some(
          (item) => item._id === sub._id
        )
      );
    }

    const after = await Subscription.findById(sub._id).lean();
    assert.equal(after.status, 'Canceled');
    assert.equal(
      after.canceledAt.toISOString(),
      before.canceledAt.toISOString()
    );
    assert.deepEqual(after.participants, before.participants);
    assert.deepEqual(
      after.hiddenForUserIds.map(String).sort(),
      [String(dana._id), String(owner._id)].sort()
    );

    const details = await subscriptionRequest(sub._id, noaToken);
    assert.equal(details.status, 200);
    const body = await details.json();

    assert.equal(body.data.status, 'Canceled');
    assert.equal(body.data.acceptedParticipantsCount, 3);
    assert.deepEqual(
      body.data.participants.map((p) => p.shareAmount),
      beforeBody.data.participants.map((p) => p.shareAmount)
    );

    const payment = await subscriptionRequest(
      sub._id, danaToken, 'PATCH', '/participants/payment',
      { paymentStatus: 'Paid' }
    );
    assert.equal(payment.status, 404);

    assert.equal(await Notification.countDocuments({
      relatedEntityId: sub._id,
      title: 'Shared subscription canceled',
    }), 2);
  });

  it('Unauthorized users cannot delete shared subscriptions', async () => {
    const sub = await createAcceptedSharedSubscription();

    for (const token of [outsiderToken, danaToken]) {
      const response = await subscriptionRequest(
        sub._id, token, 'DELETE'
      );
      assert.equal(response.status, 403);
    }

    const cancel = await subscriptionRequest(
      sub._id, ownerToken, 'PATCH', '/cancel'
    );
    assert.equal(cancel.status, 200);

    const response = await subscriptionRequest(
      sub._id, outsiderToken, 'DELETE'
    );
    assert.equal(response.status, 403);

    const stored = await Subscription.findById(sub._id);
    assert.equal(stored.status, 'Canceled');
    assert.equal(stored.hiddenForUserIds.length, 0);
    assert.equal(stored.participants.length, 3);
  });


  it('POST /:id/participants invites registered & unregistered users, converts personal sub, and blocks duplicates with 409', async () => {
    const sub = await createBaseSubscription([]);
    assert.equal(sub.isShared, false);

    // Non-owner gets 403 NOT_SUBSCRIPTION_OWNER
    const forbiddenRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${danaToken}`,
        },
        body: JSON.stringify({ emails: ['noa@example.com'] }),
      }
    );
    const forbiddenBody = await forbiddenRes.json();
    assert.equal(forbiddenRes.status, 403);
    assert.equal(forbiddenBody.error.code, 'NOT_SUBSCRIPTION_OWNER');

    // Owner invites registered (dana) and unregistered (guest@example.com)
    const addRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({ emails: ['dana@example.com', 'guest@example.com'] }),
      }
    );
    const addBody = await addRes.json();
    assert.equal(addRes.status, 201);
    assert.equal(addBody.success, true);
    assert.equal(addBody.data.acceptedParticipantsCount, 1);
    assert.equal(addBody.data.participants.length, 3);
    assert.equal(addBody.data.participants[0].shareAmount, 100);
    assert.equal(addBody.data.participants[1].shareAmount, 0);
    assert.equal(addBody.data.participants[2].userId, null);
    assert.equal(addBody.data.participants[2].shareAmount, 0);

    // Duplicate email returns 409 PARTICIPANT_ALREADY_EXISTS
    const dupRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify({ emails: ['dana@example.com'] }),
      }
    );
    const dupBody = await dupRes.json();
    assert.equal(dupRes.status, 409);
    assert.equal(dupBody.error.code, 'PARTICIPANT_ALREADY_EXISTS');
  });

  it('PATCH /:id/participants/invitation handles accept (with penny rounding) and decline (removes & recalculates)', async () => {
    const sub = await createBaseSubscription(['dana@example.com', 'noa@example.com']);

    // Outsider gets 403 NOT_PARTICIPANT
    const outsiderRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${outsiderToken}`,
        },
        body: JSON.stringify({ action: 'accept' }),
      }
    );
    const outsiderBody = await outsiderRes.json();
    assert.equal(outsiderRes.status, 403);
    assert.equal(outsiderBody.error.code, 'NOT_PARTICIPANT');

    // Dana & Noa accept -> 100 split 3 ways: Owner 33.34, Dana 33.33, Noa 33.33
    await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${danaToken}`,
      },
      body: JSON.stringify({ action: 'accept' }),
    });

    const noaAcceptRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${noaToken}`,
        },
        body: JSON.stringify({ action: 'accept' }),
      }
    );
    const noaAcceptBody = await noaAcceptRes.json();
    assert.equal(noaAcceptRes.status, 200);
    assert.equal(noaAcceptBody.data.acceptedParticipantsCount, 3);
    const ownerEntry = noaAcceptBody.data.participants.find((p) => p.isOwner);
    const danaEntry = noaAcceptBody.data.participants.find((p) => p.email === 'dana@example.com');
    assert.equal(ownerEntry.shareAmount, 33.34);
    assert.equal(danaEntry.shareAmount, 33.33);

    // Invite outsider later and let outsider decline -> removed and split stays 3-way
    await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ emails: ['roy@example.com'] }),
    });

    const declineRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${outsiderToken}`,
        },
        body: JSON.stringify({ action: 'decline' }),
      }
    );
    const declineBody = await declineRes.json();
    assert.equal(declineRes.status, 200);
    assert.equal(declineBody.data.participants.length, 3);
    assert.equal(
      declineBody.data.participants.some((p) => p.email === 'roy@example.com'),
      false
    );
  });

  it('PATCH /:id/participants/payment updates Paid/Unpaid with paidAt and blocks Pending/outsiders with 403', async () => {
    const sub = await createBaseSubscription(['dana@example.com']);

    // Pending participant cannot mark Paid before accepting
    const pendingPayRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/payment`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${danaToken}`,
        },
        body: JSON.stringify({ paymentStatus: 'Paid' }),
      }
    );
    const pendingPayBody = await pendingPayRes.json();
    assert.equal(pendingPayRes.status, 403);
    assert.equal(pendingPayBody.error.code, 'NOT_PARTICIPANT');

    // Dana accepts, then marks Paid
    await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${danaToken}`,
      },
      body: JSON.stringify({ action: 'accept' }),
    });

    const paidRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/payment`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${danaToken}`,
        },
        body: JSON.stringify({ paymentStatus: 'Paid' }),
      }
    );
    const paidBody = await paidRes.json();
    assert.equal(paidRes.status, 200);
    assert.equal(paidBody.data.participant.paymentStatus, 'Paid');
    assert.ok(paidBody.data.participant.paidAt);

    // Dana marks Unpaid -> paidAt becomes null
    const unpaidRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/payment`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${danaToken}`,
        },
        body: JSON.stringify({ paymentStatus: 'Unpaid' }),
      }
    );
    const unpaidBody = await unpaidRes.json();
    assert.equal(unpaidRes.status, 200);
    assert.equal(unpaidBody.data.participant.paymentStatus, 'Unpaid');
    assert.equal(unpaidBody.data.participant.paidAt, null);
  });

  it('DELETE /:id/participants/:identifier enforces 403, 404, 422 OWNER_CANNOT_LEAVE, and supports self-leave & email removal', async () => {
    const sub = await createBaseSubscription([
      'dana@example.com',
      'noa@example.com',
      'unregistered@example.com',
    ]);

    await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${danaToken}`,
      },
      body: JSON.stringify({ action: 'accept' }),
    });
    await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${noaToken}`,
      },
      body: JSON.stringify({ action: 'accept' }),
    });

    // Owner cannot remove themselves -> 422 OWNER_CANNOT_LEAVE
    const ownerLeaveRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${owner._id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    const ownerLeaveBody = await ownerLeaveRes.json();
    assert.equal(ownerLeaveRes.status, 422);
    assert.equal(ownerLeaveBody.error.code, 'OWNER_CANNOT_LEAVE');

    // Member cannot remove another member -> 403 FORBIDDEN
    const crossRemoveRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${noa._id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${danaToken}` },
      }
    );
    const crossRemoveBody = await crossRemoveRes.json();
    assert.equal(crossRemoveRes.status, 403);
    assert.equal(crossRemoveBody.error.code, 'FORBIDDEN');

    // Non-existent participant -> 404 RESOURCE_NOT_FOUND
    const notFoundRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${outsider._id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    assert.equal(notFoundRes.status, 404);

    // Owner removes unregistered participant by URL-encoded email
    const encodedEmail = encodeURIComponent('unregistered@example.com');
    const removeGuestRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${encodedEmail}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      }
    );
    const removeGuestBody = await removeGuestRes.json();
    assert.equal(removeGuestRes.status, 200);
    assert.equal(removeGuestBody.data.participants.length, 3);

    // Dana leaves subscription voluntarily -> split recalculates to 50 / 50
    const selfLeaveRes = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${dana._id}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${danaToken}` },
      }
    );
    const selfLeaveBody = await selfLeaveRes.json();
    assert.equal(selfLeaveRes.status, 200);
    assert.equal(selfLeaveBody.data.acceptedParticipantsCount, 2);
    assert.equal(selfLeaveBody.data.participants[0].shareAmount, 50);
    assert.equal(selfLeaveBody.data.participants[1].shareAmount, 50);
  });


  it('prevents duplicate participants during concurrent invitations', async () => {
  const sub = await createBaseSubscription([]);

  const invite = () =>
    fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({
        emails: ['dana@example.com'],
      }),
    });

  const responses = await Promise.all([
    invite(),
    invite(),
  ]);

  const statuses = responses.map((res) => res.status).sort();

  assert.deepEqual(statuses, [201, 409]);

  const updated = await Subscription.findById(sub._id);

  assert.equal(updated.participants.length, 2);

  assert.equal(
    updated.participants.filter(
      (p) => p.email === 'dana@example.com'
    ).length,
    1
  );

  assert.equal(
    updated.participants.filter(
      (p) => String(p.userId) === String(owner._id)
    ).length,
    1
  );
});


it('supports concurrent invitations to different participants', async () => {
  const sub = await createBaseSubscription([]);

  const invite = (email) =>
    fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ emails: [email] }),
    });

  const responses = await Promise.all([
    invite('dana@example.com'),
    invite('noa@example.com'),
  ]);

  assert.deepEqual(
    responses.map((res) => res.status),
    [201, 201]
  );

  const updated = await Subscription.findById(sub._id);

  assert.equal(updated.participants.length, 3);

  assert.equal(
    updated.participants.filter(
      (p) => String(p.userId) === String(owner._id)
    ).length,
    1
  );

  assert.equal(
    updated.participants.filter(
      (p) => p.email === 'dana@example.com'
    ).length,
    1
  );

  assert.equal(
    updated.participants.filter(
      (p) => p.email === 'noa@example.com'
    ).length,
    1
  );
});


  it('updates one participant payment without affecting others', async () => {
    const sub = await createBaseSubscription([
      'dana@example.com',
      'noa@example.com',
    ]);

    const request = (endpoint, token, body) =>
      fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${endpoint}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

    for (const token of [danaToken, noaToken]) {
      const res = await request('invitation', token, { action: 'accept' });
      assert.equal(res.status, 200);
    }

    const before = await Subscription.findById(sub._id).lean();

    const res = await request('payment', danaToken, {
      paymentStatus: 'Paid',
    });

    assert.equal(res.status, 200);

    const updated = await Subscription.findById(sub._id).lean();

    const danaEntry = updated.participants.find(
      (p) => String(p.userId) === String(dana._id)
    );

    assert.equal(danaEntry.paymentStatus, 'Paid');
    assert.ok(danaEntry.paidAt);

    assert.deepEqual(
      updated.participants.filter(
        (p) => String(p.userId) !== String(dana._id)
      ),
      before.participants.filter(
        (p) => String(p.userId) !== String(dana._id)
      )
    );
  });

  it('preserves concurrent payment updates by different participants', async () => {
    const sub = await createBaseSubscription([
      'dana@example.com',
      'noa@example.com',
    ]);

    const request = (endpoint, token, body) =>
      fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${endpoint}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      });

    for (const token of [danaToken, noaToken]) {
      const res = await request('invitation', token, { action: 'accept' });
      assert.equal(res.status, 200);
    }

    const responses = await Promise.all([
      request('payment', danaToken, { paymentStatus: 'Paid' }),
      request('payment', noaToken, { paymentStatus: 'Paid' }),
    ]);

    assert.deepEqual(responses.map((res) => res.status), [200, 200]);

    const updated = await Subscription.findById(sub._id);

    assert.equal(updated.participants.length, 3);

    for (const user of [dana, noa]) {
      const participant = updated.participants.find(
        (p) => String(p.userId) === String(user._id)
      );

      assert.equal(participant.paymentStatus, 'Paid');
      assert.ok(participant.paidAt);
    }

    const ownerEntry = updated.participants.find(
      (p) => String(p.userId) === String(owner._id)
    );

    assert.equal(ownerEntry.paymentStatus, 'Unpaid');
    assert.equal(ownerEntry.paidAt, null);
  });

  it('rejects payment updates by an outsider', async () => {
    const sub = await createBaseSubscription(['dana@example.com']);

    const before = await Subscription.findById(sub._id).lean();

    const res = await fetch(
      `${baseUrl}/api/v1/subscriptions/${sub._id}/participants/payment`,
      {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${outsiderToken}`,
        },
        body: JSON.stringify({ paymentStatus: 'Paid' }),
      }
    );

    const body = await res.json();

    assert.equal(res.status, 403);
    assert.equal(body.error.code, 'NOT_PARTICIPANT');

    const updated = await Subscription.findById(sub._id).lean();
    assert.deepEqual(updated.participants, before.participants);
  });

  it('rejects accepting an already accepted invitation', async () => {
    const sub = await createBaseSubscription(['dana@example.com']);

    const accept = () =>
      fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/invitation`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${danaToken}`,
        },
        body: JSON.stringify({ action: 'accept' }),
      });

    const first = await accept();
    assert.equal(first.status, 200);

    const second = await accept();
    const body = await second.json();

    assert.equal(second.status, 400);
    assert.equal(body.error.code, 'BUSINESS_RULE_VIOLATION');

    const updated = await Subscription.findById(sub._id);

    assert.equal(updated.participants.length, 2);

    const participant = updated.participants.find(
      (p) => String(p.userId) === String(dana._id)
    );

    assert.equal(participant.invitationStatus, 'Accepted');
  });

  it('rejects invalid participant request payloads', async () => {
    const sub = await createBaseSubscription(['dana@example.com']);

    const before = await Subscription.findById(sub._id).lean();

    const cases = [
      ['POST', '', ownerToken, { emails: [] }],
      ['POST', '', ownerToken, { emails: ['invalid-email'] }],
      ['POST', '', ownerToken, { emails: 'dana@example.com' }],
      ['PATCH', '/invitation', danaToken, { action: 'invalid' }],
      ['PATCH', '/payment', danaToken, { paymentStatus: 'invalid' }],
    ];

    for (const [method, endpoint, token, payload] of cases) {
      const res = await fetch(
        `${baseUrl}/api/v1/subscriptions/${sub._id}/participants${endpoint}`,
        {
          method,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        }
      );

      const body = await res.json();

      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    }

    const updated = await Subscription.findById(sub._id).lean();
    assert.deepEqual(updated.participants, before.participants);
  });



  it('requires authentication on all participant endpoints', async () => {
    const sub = await createBaseSubscription(['dana@example.com']);

    const before = await Subscription.findById(sub._id).lean();

    const cases = [
      ['POST', '', { emails: ['noa@example.com'] }],
      ['PATCH', '/invitation', { action: 'accept' }],
      ['PATCH', '/payment', { paymentStatus: 'Paid' }],
      ['DELETE', `/${dana._id}`, undefined],
    ];

    for (const [method, endpoint, payload] of cases) {
      const res = await fetch(
        `${baseUrl}/api/v1/subscriptions/${sub._id}/participants${endpoint}`,
        {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      );

      assert.equal(res.status, 401, `${method} ${endpoint}`);
    }

    const updated = await Subscription.findById(sub._id).lean();
    assert.deepEqual(updated.participants, before.participants);
  });



  it('keeps billing calculations consistent between participant updates and subscription GET', async () => {
    for (const frequency of ['daily', 'weekly', 'monthly', 'yearly', 'biennial']) {
      const sub = await createBaseSubscription(['dana@example.com']);

      await Subscription.findByIdAndUpdate(sub._id, {
        frequency,
      }, { runValidators: true });

      const url = `${baseUrl}/api/v1/subscriptions/${sub._id}`;
      const headers = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${danaToken}`,
      };

      const acceptRes = await fetch(`${url}/participants/invitation`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ action: 'accept' }),
      });

      assert.equal(acceptRes.status, 200);
      const accepted = (await acceptRes.json()).data;

      const getRes = await fetch(url, { headers });
      assert.equal(getRes.status, 200);
      const retrieved = (await getRes.json()).data;

      assert.equal(accepted.personalShare, 50);

      for (const field of [
        'totalActivePrice',
        'personalShare',
        'personalShareILS',
        'currentMonthExpectedILS',
        'acceptedParticipantsCount',
      ]) {
        assert.equal(
          accepted[field],
          retrieved[field],
          `${frequency}: ${field}`
        );
      }

      assert.deepEqual(accepted.participants, retrieved.participants);
    }
  });


  // Cost allocation regressions (Issue 5.2).
  it('preserves every penny for a tiny shared price across real persisted participants and their subscription views', async () => {
    const stored = await Subscription.create({
      ownerUserId: owner._id,
      name: 'Five Penny Subscription',
      category: 'Other',
      price: 0.05,
      currency: 'ILS',
      frequency: 'monthly',
      originalBillingDate: new Date('2026-01-01T00:00:00.000Z'),
      nextBillingDate: new Date('2026-12-01T00:00:00.000Z'),
      status: 'Active',
      participants: [
        { userId: dana._id, email: dana.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: outsider._id, email: outsider.email, invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
        { userId: owner._id, email: owner.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: noa._id, email: noa.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: null, email: 'unregistered@example.com', invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
      ],
    });

    for (const [token, expectedShare] of [
      [ownerToken, 0.03], [danaToken, 0.01], [noaToken, 0.01], [outsiderToken, 0],
    ]) {
      const response = await fetch(`${baseUrl}/api/v1/subscriptions/${stored._id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(response.status, 200);
      const { data } = await response.json();
      assert.equal(data.totalActivePrice, 0.05);
      assert.equal(data.acceptedParticipantsCount, 3);
      assert.equal(data.personalShare, expectedShare);
      assert.equal(data.personalShareILS, expectedShare);
      assert.deepEqual(Object.fromEntries(data.participants.map((p) => [p.email, p.shareAmount])), {
        [dana.email]: 0.01,
        [outsider.email]: 0,
        [owner.email]: 0.03,
        [noa.email]: 0.01,
        'unregistered@example.com': 0,
      });
      assert.equal(data.participants.reduce((sum, p) => sum + Math.round(p.shareAmount * 100), 0), 5);
    }
  });

  it('splits the active offer price, not the regular price, for every accepted participant', async () => {
    const { subscriptionService } = require('../../../src/modules/subscriptions/subscription.service');
    const base = {
      ownerUserId: owner._id,
      name: 'Shared Offer Subscription',
      category: 'Software',
      price: 100,
      currency: 'ILS',
      frequency: 'monthly',
      originalBillingDate: new Date('2026-12-01T00:00:00.000Z'),
      nextBillingDate: new Date('2027-01-01T00:00:00.000Z'),
      participants: [
        { userId: owner._id, email: owner.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: dana._id, email: dana.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: noa._id, email: noa.email, invitationStatus: 'Accepted', paymentStatus: 'Unpaid' },
        { userId: outsider._id, email: outsider.email, invitationStatus: 'Pending', paymentStatus: 'Unpaid' },
      ],
    };
    const startDate = new Date('2026-12-01T00:00:00.000Z');
    const endDate = new Date('2026-12-15T00:00:00.000Z');
    const during = new Date('2026-12-10T00:00:00.000Z');
    const after = new Date('2026-12-16T00:00:00.000Z');
    const cases = [
      {
        status: 'Trial',
        offer: { type: 'freeTrial', startDate, endDate, price: 0, currency: 'ILS', frequency: 'monthly' },
        activePrice: 0,
        shares: [0, 0, 0, 0],
      },
      {
        status: 'Introductory',
        offer: { type: 'introductoryPrice', startDate, endDate, price: 7.01, currency: 'USD', frequency: 'monthly' },
        activePrice: 7.01,
        shares: [2.35, 2.33, 2.33, 0],
      },
    ];

    for (const { status, offer, activePrice, shares } of cases) {
      const stored = await Subscription.create({ ...base, status, offer });
      const userIds = [owner._id, dana._id, noa._id, outsider._id];
      for (const [index, userId] of userIds.entries()) {
        const view = await subscriptionService.getSubscriptionById(
          String(stored._id), String(userId), during
        );
        assert.equal(view.totalActivePrice, activePrice);
        assert.equal(view.acceptedParticipantsCount, 3);
        assert.equal(view.personalShare, shares[index]);
        assert.deepEqual(view.participants.map((p) => p.shareAmount), shares);
      }
      const regular = await subscriptionService.getSubscriptionById(
        String(stored._id), String(owner._id), after
      );
      assert.equal(regular.totalActivePrice, 100);
      assert.equal(regular.personalShare, 33.34);
      assert.deepEqual(regular.participants.map((p) => p.shareAmount), [33.34, 33.33, 33.33, 0]);
    }
  });


  // Invitation and repository edge cases (Issue 5.2).
  const inviteByApi = (id, emails) => fetch(
    `${baseUrl}/api/v1/subscriptions/${id}/participants`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${ownerToken}`,
      },
      body: JSON.stringify({ emails }),
    }
  );

  it('normalizes case and whitespace and deduplicates emails in a single invitation batch', async () => {
    const sub = await createBaseSubscription();
    const response = await inviteByApi(sub._id, [
      ' DANA@EXAMPLE.COM ', 'dana@example.com', 'GUEST@EXAMPLE.COM', 'guest@example.com',
    ]);
    assert.equal(response.status, 201);
    const { data } = await response.json();
    assert.equal(data.acceptedParticipantsCount, 1);
    assert.equal(data.participants.length, 3);
    assert.deepEqual(Object.fromEntries(data.participants.map((p) => [p.email, p.shareAmount])), {
      [owner.email]: 100, [dana.email]: 0, 'guest@example.com': 0,
    });

    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 3);
    const byEmail = new Map(stored.participants.map((p) => [p.email, p]));
    assert.equal(String(byEmail.get(owner.email).userId), String(owner._id));
    assert.equal(byEmail.get(owner.email).invitationStatus, 'Accepted');
    assert.equal(String(byEmail.get(dana.email).userId), String(dana._id));
    assert.equal(byEmail.get('guest@example.com').userId, null);
    for (const email of [dana.email, 'guest@example.com']) {
      const p = byEmail.get(email);
      assert.equal(p.invitationStatus, 'Pending');
      assert.equal(p.paymentStatus, 'Unpaid');
      assert.equal(p.paidAt, null);
    }
  });

  it('rejects a mixed duplicate/new invitation batch without persisting any new participants', async () => {
    const sub = await createBaseSubscription([dana.email]);
    const before = await Subscription.findById(sub._id).lean();
    const response = await inviteByApi(sub._id, [noa.email, 'DANA@EXAMPLE.COM', 'guest@example.com']);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'PARTICIPANT_ALREADY_EXISTS');
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants);
  });

  it('rejects a normalized self-invitation without converting a personal subscription', async () => {
    const sub = await createBaseSubscription();
    const response = await inviteByApi(sub._id, [' AYALA@EXAMPLE.COM ', dana.email]);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'SELF_INVITATION_NOT_ALLOWED');
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 0);
  });

  it('prevents inviting the same registered user again after their email changes', async () => {
    const sub = await createBaseSubscription([dana.email]);
    const before = await Subscription.findById(sub._id).lean();
    await User.updateOne({ _id: dana._id }, { $set: { email: 'dana-new@example.com' } });

    const response = await inviteByApi(sub._id, ['dana-new@example.com', noa.email]);
    assert.equal(response.status, 409);
    assert.equal((await response.json()).error.code, 'PARTICIPANT_ALREADY_EXISTS');
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants);
    assert.equal(after.participants.filter((p) => String(p.userId) === String(dana._id)).length, 1);
  });

  it('links a real invitation after registration without allocating a share until acceptance', async () => {
    const sub = await createBaseSubscription();
    const email = 'new-guest@example.com';
    const inviteResponse = await inviteByApi(sub._id, [email]);
    assert.equal(inviteResponse.status, 201);
    const invited = (await inviteResponse.json()).data;
    const pending = invited.participants.find((p) => p.email === email);
    assert.equal(pending.userId, null);
    assert.equal(pending.invitationStatus, 'Pending');
    assert.equal(pending.shareAmount, 0);

    const registerResponse = await fetch(`${baseUrl}/api/v1/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Invited Guest', email: 'NEW-GUEST@EXAMPLE.COM', password: 'GuestPassword123!',
      }),
    });
    assert.equal(registerResponse.status, 201);
    const registration = (await registerResponse.json()).data;
    const guest = await User.findOne({ email }).lean();
    assert.ok(guest);
    const stored = await Subscription.findById(sub._id).lean();
    const linked = stored.participants.find((p) => p.email === email);
    assert.equal(String(linked.userId), String(guest._id));
    assert.equal(linked.invitationStatus, 'Pending');
    assert.equal(linked.paymentStatus, 'Unpaid');
    assert.equal(linked.paidAt, null);

    const url = `${baseUrl}/api/v1/subscriptions/${sub._id}`;
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${registration.token}`,
    };
    const pendingView = await fetch(url, { headers });
    assert.equal(pendingView.status, 200);
    const pendingData = (await pendingView.json()).data;
    assert.equal(pendingData.personalShare, 0);
    assert.equal(pendingData.acceptedParticipantsCount, 1);

    const acceptResponse = await fetch(`${url}/participants/invitation`, {
      method: 'PATCH', headers, body: JSON.stringify({ action: 'accept' }),
    });
    assert.equal(acceptResponse.status, 200);
    const accepted = (await acceptResponse.json()).data;
    assert.equal(accepted.acceptedParticipantsCount, 2);
    assert.equal(accepted.personalShare, 50);
    assert.equal(accepted.participants.find((p) => p.email === email).invitationStatus, 'Accepted');
    assert.equal(accepted.participants.find((p) => p.isOwner).shareAmount, 50);
    const final = await Subscription.findById(sub._id).lean();
    assert.equal(final.participants.length, 2);
    assert.equal(final.participants.find((p) => p.email === email).invitationStatus, 'Accepted');
  });


  // Invitation responses and persisted membership (Issue 5.2).
  const respondByApi = (id, token, action) => fetch(
    `${baseUrl}/api/v1/subscriptions/${id}/participants/invitation`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action }),
    }
  );

  const subscriptionView = (id, token) => fetch(`${baseUrl}/api/v1/subscriptions/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  const subscriptionList = (token) => fetch(`${baseUrl}/api/v1/subscriptions`, {
    headers: { Authorization: `Bearer ${token}` },
  });

  it('includes a Pending subscription in the invited user list only after acceptance', async () => {
    const sub = await createBaseSubscription([dana.email]);
    const before = await subscriptionList(danaToken);
    assert.equal(before.status, 200);
    const beforeBody = await before.json();
    assert.deepEqual(beforeBody.data.subscriptions, []);
    assert.equal(beforeBody.meta.summary.totalExpectedILS, 0);

    const pendingView = await subscriptionView(sub._id, danaToken);
    assert.equal(pendingView.status, 200);
    assert.equal((await pendingView.json()).data.personalShare, 0);

    const result = await respondByApi(sub._id, danaToken, 'accept');
    assert.equal(result.status, 200);
    const accepted = (await result.json()).data;
    assert.equal(accepted.personalShare, 50);
    assert.equal(accepted.acceptedParticipantsCount, 2);

    const after = await subscriptionList(danaToken);
    assert.equal(after.status, 200);
    const afterBody = await after.json();
    assert.equal(afterBody.data.subscriptions.length, 1);
    assert.equal(afterBody.data.subscriptions[0]._id, sub._id);
    assert.equal(afterBody.data.subscriptions[0].personalShare, 50);
    assert.equal(afterBody.meta.summary.totalExpectedILS, accepted.currentMonthExpectedILS);
  });

  it('fully removes a declined invitation, revokes its access, and allows a fresh invitation', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email]);
    const accepted = await respondByApi(sub._id, danaToken, 'accept');
    assert.equal(accepted.status, 200);

    const decline = await respondByApi(sub._id, noaToken, 'decline');
    assert.equal(decline.status, 200);
    const data = (await decline.json()).data;
    assert.equal(data.acceptedParticipantsCount, 2);
    assert.equal(data.personalShare, 0);
    assert.deepEqual(Object.fromEntries(data.participants.map((p) => [p.email, p.shareAmount])), {
      [owner.email]: 50, [dana.email]: 50,
    });

    const persisted = await Subscription.findById(sub._id).lean();
    assert.equal(persisted.participants.length, 2);
    assert.ok(!persisted.participants.some((p) => p.email === noa.email || String(p.userId) === String(noa._id)));
    const forbiddenView = await subscriptionView(sub._id, noaToken);
    assert.equal(forbiddenView.status, 403);
    for (const action of ['accept', 'decline']) {
      const repeated = await respondByApi(sub._id, noaToken, action);
      assert.equal(repeated.status, 403);
      assert.equal((await repeated.json()).error.code, 'NOT_PARTICIPANT');
    }

    const reinvite = await inviteByApi(sub._id, [noa.email]);
    assert.equal(reinvite.status, 201);
    const reinvited = (await reinvite.json()).data;
    const pending = reinvited.participants.find((p) => p.email === noa.email);
    assert.equal(pending.invitationStatus, 'Pending');
    assert.equal(pending.shareAmount, 0);
    assert.equal(pending.paymentStatus, 'Unpaid');
    assert.equal(pending.paidAt, null);
    const reaccept = await respondByApi(sub._id, noaToken, 'accept');
    assert.equal(reaccept.status, 200);
    const final = (await reaccept.json()).data;
    assert.equal(final.acceptedParticipantsCount, 3);
    assert.equal(final.personalShare, 33.33);
    assert.equal(final.participants.find((p) => p.isOwner).shareAmount, 33.34);
    const finalStored = await Subscription.findById(sub._id).lean();
    assert.equal(finalStored.participants.filter((p) => String(p.userId) === String(noa._id)).length, 1);
    assert.equal(finalStored.participants.find((p) => p.email === noa.email).invitationStatus, 'Accepted');
  });

  it('rejects an accepted member declining and an owner declining without modifying stored participants', async () => {
    const sub = await createBaseSubscription([dana.email]);
    const accept = await respondByApi(sub._id, danaToken, 'accept');
    assert.equal(accept.status, 200);
    const before = await Subscription.findById(sub._id).lean();

    const memberDecline = await respondByApi(sub._id, danaToken, 'decline');
    assert.equal(memberDecline.status, 400);
    assert.equal((await memberDecline.json()).error.code, 'BUSINESS_RULE_VIOLATION');
    const ownerDecline = await respondByApi(sub._id, ownerToken, 'decline');
    assert.equal(ownerDecline.status, 422);
    assert.equal((await ownerDecline.json()).error.code, 'OWNER_CANNOT_LEAVE');
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants);
  });

  it('returns 404 for accept and decline on a nonexistent subscription', async () => {
    const nonexistentId = new mongoose.Types.ObjectId();
    for (const action of ['accept', 'decline']) {
      const result = await respondByApi(nonexistentId, danaToken, action);
      assert.equal(result.status, 404);
      assert.equal((await result.json()).error.code, 'RESOURCE_NOT_FOUND');
    }
  });

  it('preserves both acceptances when different participants respond concurrently', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email, 'guest@example.com']);
    const results = await Promise.all([
      respondByApi(sub._id, danaToken, 'accept'),
      respondByApi(sub._id, noaToken, 'accept'),
    ]);
    assert.deepEqual(results.map((r) => r.status), [200, 200]);
    await Promise.all(results.map((r) => r.json()));
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 4);
    assert.equal(stored.participants.find((p) => p.email === dana.email).invitationStatus, 'Accepted');
    assert.equal(stored.participants.find((p) => p.email === noa.email).invitationStatus, 'Accepted');
    assert.equal(stored.participants.find((p) => p.email === 'guest@example.com').invitationStatus, 'Pending');
    const view = await subscriptionView(sub._id, ownerToken);
    assert.equal(view.status, 200);
    const data = (await view.json()).data;
    assert.equal(data.acceptedParticipantsCount, 3);
    assert.deepEqual(Object.fromEntries(data.participants.map((p) => [p.email, p.shareAmount])), {
      [owner.email]: 33.34, [dana.email]: 33.33, [noa.email]: 33.33, 'guest@example.com': 0,
    });
  });

  it('allows only one acceptance when two concurrent requests observe the same Pending invitation', async (t) => {
    const sub = await createBaseSubscription([dana.email]);
    const repository = require('../../../src/repositories/subscription.repository');
    const originalFind = repository.findSubscriptionById;
    let pendingReads = 0;
    let release;
    const bothRead = new Promise((resolve) => { release = resolve; });
    // Force both operations to read the Pending state before either writes.
    // All reads and updates still use the real MongoDB repository.
    const timeout = setTimeout(release, 5000);
    t.mock.method(repository, 'findSubscriptionById', async (...args) => {
      const result = await originalFind.apply(repository, args);
      if (String(args[0]) === sub._id && pendingReads < 2) {
        const participant = result.participants.find((p) => p.email === dana.email);
        assert.equal(participant.invitationStatus, 'Pending');
        pendingReads += 1;
        if (pendingReads === 2) release();
        await bothRead;
      }
      return result;
    });

    let responses;
    try {
      responses = await Promise.all([
        respondByApi(sub._id, danaToken, 'accept'),
        respondByApi(sub._id, danaToken, 'accept'),
      ]);
    } finally {
      clearTimeout(timeout);
      release();
    }
    const results = await Promise.all(responses.map(async (r) => ({
      status: r.status, body: await r.json(),
    })));
    assert.equal(pendingReads, 2, 'Both requests must read the Pending state');
    assert.equal(results.filter((r) => r.status === 200).length, 1,
      `Only one Pending-to-Accepted transition may succeed; got ${results.map((r) => r.status).join(', ')}`);
    const rejected = results.find((r) => r.status !== 200);
    assert.ok([400, 404, 409].includes(rejected.status), `Unexpected status: ${rejected.status}`);
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 2);
    assert.equal(stored.participants.find((p) => p.email === dana.email).invitationStatus, 'Accepted');
  });


  it('does not remove an invitation when acceptance wins between the decline read and write', { timeout: 10000 }, async (t) => {
    const sub = await createBaseSubscription([dana.email]);
    const repository = require('../../../src/repositories/subscription.repository');
    const originalRemove = repository.removeParticipant;
    let markReached;
    let release;
    const reached = new Promise((resolve) => { markReached = resolve; });
    const proceed = new Promise((resolve) => { release = resolve; });
    t.mock.method(repository, 'removeParticipant', async (...args) => {
      markReached();
      await proceed;
      return originalRemove.apply(repository, args);
    });

    const declining = respondByApi(sub._id, danaToken, 'decline');
    let accepted;
    try {
      await Promise.race([
        reached,
        declining.then((r) => { throw new Error(`Decline finished before its write: ${r.status}`); }),
      ]);
      accepted = await respondByApi(sub._id, danaToken, 'accept');
    } finally {
      release();
    }
    const declined = await declining;
    assert.equal(accepted.status, 200);
    assert.equal(declined.status, 400);
    assert.equal((await declined.json()).error.code, 'BUSINESS_RULE_VIOLATION');
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 2);
    assert.equal(stored.participants.find((p) => p.email === dana.email).invitationStatus, 'Accepted');
  });

  it('does not recreate an invitation when decline wins between the acceptance read and write', { timeout: 10000 }, async (t) => {
    const sub = await createBaseSubscription([dana.email]);
    const repository = require('../../../src/repositories/subscription.repository');
    const originalUpdate = repository.updateParticipant;
    let markReached;
    let release;
    const reached = new Promise((resolve) => { markReached = resolve; });
    const proceed = new Promise((resolve) => { release = resolve; });
    t.mock.method(repository, 'updateParticipant', async (...args) => {
      markReached();
      await proceed;
      return originalUpdate.apply(repository, args);
    });

    const accepting = respondByApi(sub._id, danaToken, 'accept');
    let declined;
    try {
      await Promise.race([
        reached,
        accepting.then((r) => { throw new Error(`Acceptance finished before its write: ${r.status}`); }),
      ]);
      declined = await respondByApi(sub._id, danaToken, 'decline');
    } finally {
      release();
    }
    const accepted = await accepting;
    assert.equal(declined.status, 200);
    assert.equal(accepted.status, 404);
    assert.equal((await accepted.json()).error.code, 'RESOURCE_NOT_FOUND');
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 1);
    assert.equal(String(stored.participants[0].userId), String(owner._id));
  });


  // Payment state and access control (Issue 5.2).
  const paymentByApi = (id, token, paymentStatus, extra = {}) => fetch(
    `${baseUrl}/api/v1/subscriptions/${id}/participants/payment`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ paymentStatus, ...extra }),
    }
  );

  it('rejects payment updates by the shared owner without changing participants or personal shares', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email]);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);
    const before = await Subscription.findById(sub._id).lean();
    for (const status of ['Paid', 'Unpaid']) {
      const response = await paymentByApi(sub._id, ownerToken, status);
      assert.equal(response.status, 400);
      assert.equal((await response.json()).error.code, 'BUSINESS_RULE_VIOLATION');
    }
    const stored = await Subscription.findById(sub._id).lean();
    assert.deepEqual(stored.participants, before.participants);
    for (const [token, share] of [[ownerToken, 50], [danaToken, 50], [noaToken, 0]]) {
      const view = await subscriptionView(sub._id, token);
      assert.equal(view.status, 200);
      const body = (await view.json()).data;
      assert.equal(body.personalShare, share);
      assert.equal(body.acceptedParticipantsCount, 2);
    }
  });

  it('uses the JWT identity and server timestamp rather than supplied participant or paidAt fields', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email]);
    for (const token of [danaToken, noaToken]) {
      assert.equal((await respondByApi(sub._id, token, 'accept')).status, 200);
    }
    const before = await Subscription.findById(sub._id).lean();
    const start = Date.now();
    const response = await paymentByApi(sub._id, danaToken, 'Paid', {
      userId: String(noa._id), email: noa.email, paidAt: '2000-01-01T00:00:00.000Z',
      invitationStatus: 'Pending',
    });
    assert.equal(response.status, 200);
    const { participant: actual } = (await response.json()).data;
    const finish = Date.now();
    assert.equal(actual.userId, String(dana._id));
    assert.equal(actual.email, dana.email);
    assert.equal(actual.paymentStatus, 'Paid');
    const timestamp = new Date(actual.paidAt).getTime();
    assert.ok(timestamp >= start && timestamp <= finish);
    const stored = await Subscription.findById(sub._id).lean();
    const danaEntry = stored.participants.find((p) => p.email === dana.email);
    assert.equal(danaEntry.invitationStatus, 'Accepted');
    assert.equal(danaEntry.paymentStatus, 'Paid');
    assert.equal(danaEntry.paidAt.getTime(), timestamp);
    assert.deepEqual(
      stored.participants.filter((p) => p.email !== dana.email),
      before.participants.filter((p) => p.email !== dana.email)
    );
  });

  it('rejects both payment states for Pending users and outsiders without mutating the subscription', async () => {
    const sub = await createBaseSubscription([dana.email]);
    const before = await Subscription.findById(sub._id).lean();
    for (const token of [danaToken, outsiderToken]) {
      for (const status of ['Paid', 'Unpaid']) {
        const response = await paymentByApi(sub._id, token, status);
        assert.equal(response.status, 403);
        assert.equal((await response.json()).error.code, 'NOT_PARTICIPANT');
      }
    }
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants);
  });

  it('preserves concurrent Paid and Unpaid updates by different participants', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email]);
    for (const token of [danaToken, noaToken]) {
      assert.equal((await respondByApi(sub._id, token, 'accept')).status, 200);
    }
    assert.equal((await paymentByApi(sub._id, danaToken, 'Paid')).status, 200);
    const before = await Subscription.findById(sub._id).lean();
    const results = await Promise.all([
      paymentByApi(sub._id, danaToken, 'Unpaid'),
      paymentByApi(sub._id, noaToken, 'Paid'),
    ]);
    assert.deepEqual(results.map((r) => r.status), [200, 200]);
    const after = await Subscription.findById(sub._id).lean();
    const byEmail = new Map(after.participants.map((p) => [p.email, p]));
    assert.equal(byEmail.get(dana.email).paymentStatus, 'Unpaid');
    assert.equal(byEmail.get(dana.email).paidAt, null);
    assert.equal(byEmail.get(noa.email).paymentStatus, 'Paid');
    assert.ok(byEmail.get(noa.email).paidAt instanceof Date);
    assert.deepEqual(byEmail.get(owner.email), before.participants.find((p) => p.email === owner.email));
    assert.ok(after.participants.every((p) => p.invitationStatus === 'Accepted'));
  });

  it('clears every payment on billing rollover without changing accepted membership or personal shares', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email, 'guest@example.com']);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);
    assert.equal((await paymentByApi(sub._id, danaToken, 'Paid')).status, 200);
    const repository = require('../../../src/repositories/subscription.repository');
    const before = await Subscription.findById(sub._id).lean();
    const { calculateNextBillingDate } = require('../../../src/modules/subscriptions/subscription.service');
    const newNextBillingDate = calculateNextBillingDate(
      before.originalBillingDate, before.frequency, before.nextBillingDate
    );
    assert.ok(newNextBillingDate > before.nextBillingDate);
    const rolled = await repository.rolloverSubscriptionCycle(
      sub._id, before.nextBillingDate, newNextBillingDate, true, before
    );
    assert.ok(rolled);
    const after = await Subscription.findById(sub._id).lean();
    assert.equal(after.nextBillingDate.getTime(), newNextBillingDate.getTime());
    assert.deepEqual(
      after.participants.map(({ paymentStatus, paidAt, ...p }) => p),
      before.participants.map(({ paymentStatus, paidAt, ...p }) => p)
    );
    assert.ok(after.participants.every((p) => p.paymentStatus === 'Unpaid' && p.paidAt === null));
    const view = await subscriptionView(sub._id, danaToken);
    assert.equal(view.status, 200);
    const body = (await view.json()).data;
    assert.equal(body.personalShare, 50);
    assert.equal(body.acceptedParticipantsCount, 2);
    assert.ok(body.participants.every((p) => p.paymentStatus === 'Unpaid' && p.paidAt === null));
    const paidAgain = await paymentByApi(sub._id, danaToken, 'Paid');
    assert.equal(paidAgain.status, 200);
    assert.equal((await paidAgain.json()).data.participant.paymentStatus, 'Paid');
  });

  it('does not mark a newly Pending invitation Paid when membership changes before the payment write', { timeout: 10000 }, async (t) => {
    const sub = await createBaseSubscription([dana.email]);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);
    const repository = require('../../../src/repositories/subscription.repository');
    const originalUpdate = repository.updateParticipant;
    let markReached;
    let release;
    const reached = new Promise((resolve) => { markReached = resolve; });
    const proceed = new Promise((resolve) => { release = resolve; });
    t.mock.method(repository, 'updateParticipant', async (...args) => {
      markReached();
      await proceed;
      return originalUpdate.apply(repository, args);
    });

    const paying = paymentByApi(sub._id, danaToken, 'Paid');
    try {
      await Promise.race([
        reached,
        paying.then((r) => { throw new Error(`Payment finished before its write: ${r.status}`); }),
      ]);
      const removed = await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/participants/${dana._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      assert.equal(removed.status, 200);
      const reinvited = await inviteByApi(sub._id, [dana.email]);
      assert.equal(reinvited.status, 201);
    } finally {
      release();
    }
    const response = await paying;
    const stored = await Subscription.findById(sub._id).lean();
    const member = stored.participants.find((p) => p.email === dana.email);
    assert.equal(member.invitationStatus, 'Pending');
    assert.equal(member.paymentStatus, 'Unpaid', 'A new Pending invitation must never become Paid');
    assert.equal(member.paidAt, null);
    assert.ok([403, 404].includes(response.status), `Unexpected status: ${response.status}`);
  });


  // Removal permissions, membership persistence and concurrent removals (Issue 5.2).
  const removeByApi = (id, token, identifier) => fetch(
    `${baseUrl}/api/v1/subscriptions/${id}/participants/${encodeURIComponent(identifier)}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
  );

  it('removes an accepted member by normalized email and revokes their list, detail and payment access', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email]);
    for (const token of [danaToken, noaToken]) {
      assert.equal((await respondByApi(sub._id, token, 'accept')).status, 200);
    }
    assert.equal((await paymentByApi(sub._id, noaToken, 'Paid')).status, 200);
    const before = await Subscription.findById(sub._id).lean();
    const removed = await removeByApi(sub._id, ownerToken, 'DANA@EXAMPLE.COM');
    assert.equal(removed.status, 200);
    const view = (await removed.json()).data;
    assert.equal(view.acceptedParticipantsCount, 2);
    assert.equal(view.personalShare, 50);
    assert.equal(view.participants.some((p) => p.email === dana.email), false);
    assert.equal(view.participants.find((p) => p.email === noa.email).shareAmount, 50);
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants.filter((p) => p.email !== dana.email));
    assert.equal((await subscriptionView(sub._id, danaToken)).status, 403);
    const list = await subscriptionList(danaToken);
    assert.equal(list.status, 200);
    assert.deepEqual((await list.json()).data.subscriptions, []);
    const payment = await paymentByApi(sub._id, danaToken, 'Paid');
    assert.equal(payment.status, 403);
    assert.equal((await payment.json()).error.code, 'NOT_PARTICIPANT');
  });

  it('prevents owner self-removal by email and cross-removals by Pending members and outsiders', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email, 'guest@example.com']);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);
    await Notification.deleteMany({ relatedEntityId: sub._id });
    const before = await Subscription.findById(sub._id).lean();
    const cases = [
      [ownerToken, 'AYALA@EXAMPLE.COM', 422, 'OWNER_CANNOT_LEAVE'],
      [danaToken, owner.email, 403, 'FORBIDDEN'],
      [danaToken, noa.email, 403, 'FORBIDDEN'],
      [noaToken, 'guest@example.com', 403, 'FORBIDDEN'],
      [outsiderToken, dana.email, 403, 'FORBIDDEN'],
    ];
    for (const [token, id, status, code] of cases) {
      const result = await removeByApi(sub._id, token, id);
      assert.equal(result.status, status);
      assert.equal((await result.json()).error.code, code);
    }
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants);
    assert.equal(await Notification.countDocuments({
      relatedEntityId: sub._id, type: 'SharedUpdate',
    }), 0);
  });

  it('removes a plus-addressed unregistered guest without modifying any remaining participant or cost share', async () => {
    const email = 'guest+watchdog@example.com';
    const sub = await createBaseSubscription([dana.email, email]);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);
    await Notification.deleteMany({ relatedEntityId: sub._id });
    const before = await Subscription.findById(sub._id).lean();
    const removed = await removeByApi(sub._id, ownerToken, email.toUpperCase());
    assert.equal(removed.status, 200);
    const data = (await removed.json()).data;
    assert.equal(data.acceptedParticipantsCount, 2);
    assert.deepEqual(data.participants.map((p) => p.shareAmount), [50, 50]);
    const after = await Subscription.findById(sub._id).lean();
    assert.deepEqual(after.participants, before.participants.filter((p) => p.email !== email));
    assert.equal(await Notification.countDocuments({
      relatedEntityId: sub._id, type: 'SharedUpdate',
    }), 0);
  });

  it('allows only one concurrent removal of the same member and notifies that member only once', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email]);
    for (const token of [danaToken, noaToken]) {
      assert.equal((await respondByApi(sub._id, token, 'accept')).status, 200);
      await Notification.deleteMany({ relatedEntityId: sub._id });
    }
    const responses = await Promise.all([
      removeByApi(sub._id, ownerToken, String(dana._id)),
      removeByApi(sub._id, ownerToken, dana.email),
    ]);
    assert.deepEqual(responses.map((r) => r.status).sort((a, b) => a - b), [200, 404]);
    const rejection = responses.find((r) => r.status === 404);
    assert.equal((await rejection.json()).error.code, 'RESOURCE_NOT_FOUND');
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.length, 2);
    assert.deepEqual(stored.participants.map((p) => p.email).sort(), [owner.email, noa.email].sort());
    const notifications = await Notification.find({ relatedEntityId: sub._id, type: 'SharedUpdate' }).lean();
    assert.deepEqual(notifications.map((n) => String(n.userId)), [String(dana._id)]);
    const view = await subscriptionView(sub._id, ownerToken);
    assert.equal(view.status, 200);
    assert.equal((await view.json()).data.personalShare, 50);
  });

  it('preserves concurrent removals of different participants and assigns the full cost to the remaining owner', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email, 'guest@example.com']);
    for (const token of [danaToken, noaToken]) {
      assert.equal((await respondByApi(sub._id, token, 'accept')).status, 200);
      await Notification.deleteMany({ relatedEntityId: sub._id });
    }
    const responses = await Promise.all([
      removeByApi(sub._id, danaToken, dana.email),
      removeByApi(sub._id, noaToken, String(noa._id)),
    ]);
    assert.deepEqual(responses.map((r) => r.status), [200, 200]);
    const stored = await Subscription.findById(sub._id).lean();
    assert.deepEqual(stored.participants.map((p) => p.email).sort(), [owner.email, 'guest@example.com'].sort());
    const result = await subscriptionView(sub._id, ownerToken);
    assert.equal(result.status, 200);
    const { data } = await result.json();
    assert.equal(data.acceptedParticipantsCount, 1);
    assert.equal(data.personalShare, 100);
    assert.deepEqual(Object.fromEntries(data.participants.map((p) => [p.email, p.shareAmount])), {
      [owner.email]: 100, 'guest@example.com': 0,
    });
    const ownerNotifications = await Notification.find({
      relatedEntityId: sub._id,
      userId: owner._id,
      type: 'SharedUpdate',
    }).lean();
    assert.equal(ownerNotifications.length, 2);
    assert.ok(
      ownerNotifications.every((n) => n.title === 'Participant left subscription')
    );
  });

  it('preserves the original paidAt and does not create a second notification on repeated Paid requests', async () => {
    const sub = await createBaseSubscription([dana.email]);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);
    await Notification.deleteMany({ relatedEntityId: sub._id });
    const first = await paymentByApi(sub._id, danaToken, 'Paid');
    assert.equal(first.status, 200);
    const original = (await first.json()).data.participant;
    assert.ok(original.paidAt);
    // Ensure a write using a new Date() would produce a different value.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await paymentByApi(sub._id, danaToken, 'Paid');
    assert.equal(second.status, 200);
    assert.deepEqual((await second.json()).data.participant, original);
    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.participants.find((p) => p.email === dana.email).paidAt.toISOString(), original.paidAt);
    const notifications = await Notification.find({
      relatedEntityId: sub._id, type: 'SharedUpdate',
    }).lean();
    assert.deepEqual(notifications.map((n) => String(n.userId)), [String(owner._id)]);
  });


  // Cancellation must win over any invitation whose database write has not happened yet.
  for (const shared of [false, true]) {
    it(`rejects a concurrent invitation when cancellation wins on a ${shared ? 'shared' : 'personal'} subscription`, { timeout: 10000 }, async (t) => {
      const sub = await createBaseSubscription(shared ? [noa.email] : []);
      const before = await Subscription.findById(sub._id).lean();
      const repository = require('../../../src/repositories/subscription.repository');
      const originalAdd = repository.addParticipants;
      let markReached;
      let release;
      const reached = new Promise((resolve) => { markReached = resolve; });
      const proceed = new Promise((resolve) => { release = resolve; });
      t.mock.method(repository, 'addParticipants', async (...args) => {
        markReached();
        await proceed;
        return originalAdd.apply(repository, args);
      });

      const inviting = inviteByApi(sub._id, [dana.email, 'new-guest@example.com']);
      let canceled;
      try {
        await Promise.race([
          reached,
          inviting.then((r) => { throw new Error(`Invitation finished before its write: ${r.status}`); }),
        ]);
        canceled = await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/cancel`, {
          method: 'PATCH',
          headers: { Authorization: `Bearer ${ownerToken}` },
        });
        assert.equal(canceled.status, 200);
        assert.equal((await canceled.json()).data.status, 'Canceled');
      } finally {
        release();
      }

      const result = await inviting;
      assert.equal(result.status, 400, 'Invitations must not succeed after cancellation');
      assert.equal((await result.json()).error.code, 'BUSINESS_RULE_VIOLATION');
      const after = await Subscription.findById(sub._id).lean();
      assert.equal(after.status, 'Canceled');
      assert.deepEqual(
        after.participants,
        before.participants.filter((p) => p.invitationStatus !== 'Pending')
      );
      assert.equal(await Notification.countDocuments({
        relatedEntityId: sub._id, userId: dana._id, type: 'SharedInvite',
      }), 0);
    });
  }

  it('removes pending invitations on cancellation and blocks invitation responses and participant removals', async () => {
    const sub = await createBaseSubscription([dana.email, noa.email, 'guest@example.com']);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);

    const cancelRes = await fetch(`${baseUrl}/api/v1/subscriptions/${sub._id}/cancel`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${ownerToken}` },
    });
    assert.equal(cancelRes.status, 200);

    const stored = await Subscription.findById(sub._id).lean();
    assert.equal(stored.status, 'Canceled');
    assert.deepEqual(
      stored.participants.map((p) => p.email).sort(),
      [owner.email, dana.email].sort()
    );

    const acceptRes = await respondByApi(sub._id, noaToken, 'accept');
    assert.equal(acceptRes.status, 400);
    assert.equal((await acceptRes.json()).error.code, 'BUSINESS_RULE_VIOLATION');

    const removeRes = await removeByApi(sub._id, ownerToken, dana.email);
    assert.equal(removeRes.status, 400);
    assert.equal((await removeRes.json()).error.code, 'BUSINESS_RULE_VIOLATION');
  });

  it('allows Paid and Unpaid updates on a canceled subscription until nextBillingDate', async () => {
    const sub = await createBaseSubscription([dana.email]);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);

    const futureBilling = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await Subscription.updateOne(
      { _id: sub._id },
      { $set: { status: 'Canceled', canceledAt: new Date(), nextBillingDate: futureBilling } }
    );

    const paidRes = await paymentByApi(sub._id, danaToken, 'Paid');
    assert.equal(paidRes.status, 200);
    assert.equal((await paidRes.json()).data.participant.paymentStatus, 'Paid');

    const unpaidRes = await paymentByApi(sub._id, danaToken, 'Unpaid');
    assert.equal(unpaidRes.status, 200);
    assert.equal((await unpaidRes.json()).data.participant.paymentStatus, 'Unpaid');
  });

  it('blocks payment updates on a canceled subscription after nextBillingDate has passed', async () => {
    const sub = await createBaseSubscription([dana.email]);
    assert.equal((await respondByApi(sub._id, danaToken, 'accept')).status, 200);

    const pastBilling = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await Subscription.updateOne(
      { _id: sub._id },
      { $set: { status: 'Canceled', canceledAt: new Date(), nextBillingDate: pastBilling } }
    );

    const paidRes = await paymentByApi(sub._id, danaToken, 'Paid');
    assert.equal(paidRes.status, 400);
    assert.equal((await paidRes.json()).error.code, 'BUSINESS_RULE_VIOLATION');
  });

});