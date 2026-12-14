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

});


