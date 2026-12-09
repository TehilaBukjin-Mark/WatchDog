const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');
const env = require('../../src/config/env');

// --- Mock Repositories & Email Service ---
const usersStore = new Map();
let idCounter = 1;
let sentEmails = [];

const stripSecrets = (user) => {
  if (!user) return null;
  const {
    passwordHash,
    resetPasswordToken,
    resetPasswordExpires,
    emailVerificationToken,
    emailVerificationExpires,
    ...safeUser
  } = user;
  return { ...safeUser };
};

const mockUserRepository = {
  async createUser({ name, email, passwordHash, emailNotificationsEnabled = true }) {
    const normalized = email.toLowerCase().trim();
    const now = new Date().toISOString();
    const user = {
      _id: `674f1a2b3c4d5e6f7a8b9d0${idCounter++}`,
      name,
      email: normalized,
      passwordHash,
      emailNotificationsEnabled,
      pendingEmail: null,
      resetPasswordToken: null,
      resetPasswordExpires: null,
      emailVerificationToken: null,
      emailVerificationExpires: null,
      createdAt: now,
      updatedAt: now,
    };
    usersStore.set(user._id, user);
    return stripSecrets(user);
  },

  async findUserByEmail(email, { includeSecrets = false } = {}) {
    const normalized = email.toLowerCase().trim();
    for (const user of usersStore.values()) {
      if (user.email === normalized) {
        return includeSecrets ? { ...user } : stripSecrets(user);
      }
    }
    return null;
  },

  async findUserById(userId, { includeSecrets = false } = {}) {
    const user = usersStore.get(String(userId));
    if (!user) return null;
    return includeSecrets ? { ...user } : stripSecrets(user);
  },

  async findUserByEmailVerificationHash(tokenHash) {
    const now = new Date();
    for (const user of usersStore.values()) {
      if (
        user.emailVerificationToken === tokenHash &&
        user.emailVerificationExpires &&
        new Date(user.emailVerificationExpires) > now
      ) {
        return { ...user };
      }
    }
    return null;
  },

  async updateUserById(userId, updateFields) {
    const user = usersStore.get(String(userId));
    if (!user) return null;
    Object.assign(user, updateFields, { updatedAt: new Date().toISOString() });
    return stripSecrets(user);
  },
};

const mockSubscriptionRepository = {
  async linkPendingInvitationsByEmail() {
    return 0;
  },
};

const mockEmailService = {
  async sendEmail(payload) {
    sentEmails.push(payload);
  },
};

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request.includes('repositories/user.repository')) {
    return mockUserRepository;
  }
  if (request.includes('repositories/subscription.repository')) {
    return mockSubscriptionRepository;
  }
  if (request.includes('services/email.service')) {
    return mockEmailService;
  }
  return originalLoad.apply(this, arguments);
};




const userRoutes = require('../../src/modules/users/user.routes');
const { errorMiddleware } = require('../../src/middlewares/error.middleware');


const signToken = (userId) =>
  jwt.sign({ userId }, env.jwtSecret, { expiresIn: '1h' });

describe('Users Profile Endpoints (/api/v1/users)', () => {
  let server;
  let baseUrl;
  let testUser;
  let authToken;

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/users', userRoutes);
    app.use(errorMiddleware);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api/v1/users`;
        resolve();
      });
    });
  });

  after(async () => {
    Module._load = originalLoad;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(async () => {
    usersStore.clear();
    idCounter = 1;
    sentEmails = [];

    const passwordHash = await bcrypt.hash('CurrentPass123!', 10);
    testUser = await mockUserRepository.createUser({
      name: 'איילה ביטון',
      email: 'ayala@example.com',
      passwordHash,
      emailNotificationsEnabled: true,
    });
    authToken = signToken(testUser._id);
  });

  describe('GET /me', () => {
    it('מחזיר 200 עם פרטי המשתמש המחובר ללא שדות רגישים', async () => {
      const res = await fetch(`${baseUrl}/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data._id, testUser._id);
      assert.equal(body.data.email, 'ayala@example.com');
      assert.equal(body.data.passwordHash, undefined);
      assert.equal(body.data.emailVerificationToken, undefined);
    });

    it('מחזיר 401 UNAUTHORIZED כאשר חסר טוקן אימות', async () => {
      const res = await fetch(`${baseUrl}/me`);
      const body = await res.json();

      assert.equal(res.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'UNAUTHORIZED');
    });

    it('מחזיר 404 RESOURCE_NOT_FOUND אם המשתמש נמחק מה-DB', async () => {
      usersStore.delete(testUser._id);

      const res = await fetch(`${baseUrl}/me`, {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const body = await res.json();

      assert.equal(res.status, 404);
      assert.equal(body.error.code, 'RESOURCE_NOT_FOUND');
    });
  });

  describe('PATCH /me', () => {
    it('מעדכן בהצלחה שם והעדפת התראות במייל ומחזיר 200', async () => {
      const res = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          name: '  איילה לוי  ',
          emailNotificationsEnabled: false,
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.equal(body.data.name, 'איילה לוי');
      assert.equal(body.data.emailNotificationsEnabled, false);
    });

    it('מחזיר 400 VALIDATION_ERROR כאשר נשלח גוף ריק או ערך לא בוליאני', async () => {
      const emptyRes = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({}),
      });
      const emptyBody = await emptyRes.json();
      assert.equal(emptyRes.status, 400);
      assert.equal(emptyBody.error.code, 'VALIDATION_ERROR');

      const badBoolRes = await fetch(`${baseUrl}/me`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ emailNotificationsEnabled: 'false' }),
      });
      const badBoolBody = await badBoolRes.json();
      assert.equal(badBoolRes.status, 400);
      assert.equal(badBoolBody.error.code, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /me/password', () => {
    it('משנה סיסמה בהצלחה כאשר הסיסמה הנוכחית תקינה', async () => {
      const res = await fetch(`${baseUrl}/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'CurrentPass123!',
          newPassword: 'UpdatedNewPass456!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);

      const storedUser = usersStore.get(testUser._id);
      assert.equal(await bcrypt.compare('UpdatedNewPass456!', storedUser.passwordHash), true);
    });

    it('מחזיר 401 INVALID_CREDENTIALS כאשר הסיסמה הנוכחית שגויה', async () => {
      const res = await fetch(`${baseUrl}/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'WrongCurrentPassword!',
          newPassword: 'UpdatedNewPass456!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('מחזיר 400 VALIDATION_ERROR כאשר הסיסמה החדשה זהה לנוכחית', async () => {
      const res = await fetch(`${baseUrl}/me/password`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword: 'CurrentPass123!',
          newPassword: 'CurrentPass123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
    });
  });

  describe('POST /me/email-change & POST /verify-email-change', () => {
    it('מבצע תהליך שינוי מייל דו-שלבי מלא: שמירת pendingEmail, שליחת טוקן ואימות לעדכון סופי', async () => {
      // שלב 1: בקשת שינוי מייל
      const reqRes = await fetch(`${baseUrl}/me/email-change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          newEmail: '  New.Ayala@Example.COM ',
          currentPassword: 'CurrentPass123!',
        }),
      });

      const reqBody = await reqRes.json();
      assert.equal(reqRes.status, 200);
      assert.equal(reqBody.success, true);
      assert.equal(reqBody.data.pendingEmail, 'new.ayala@example.com');

      // המייל הפעיל עדיין לא השתנה לפני האימות
      const midUser = usersStore.get(testUser._id);
      assert.equal(midUser.email, 'ayala@example.com');
      assert.equal(midUser.pendingEmail, 'new.ayala@example.com');

      // חילוץ הטוקן מהמייל שנשלח לכתובת החדשה
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].to, 'new.ayala@example.com');
      const rawToken = sentEmails[0].text.match(/token=([a-f0-9]+)/)[1];
      const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      assert.equal(midUser.emailVerificationToken, expectedHash);

      // שלב 2: אימות הטוקן והחלפת המייל בפועל
      const verifyRes = await fetch(`${baseUrl}/verify-email-change`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken }),
      });

      const verifyBody = await verifyRes.json();
      assert.equal(verifyRes.status, 200);
      assert.equal(verifyBody.success, true);
      assert.equal(verifyBody.data.email, 'new.ayala@example.com');

      // וידוא ניקוי שדות האימות הזמניים ב-DB
      const finalUser = usersStore.get(testUser._id);
      assert.equal(finalUser.email, 'new.ayala@example.com');
      assert.equal(finalUser.pendingEmail, null);
      assert.equal(finalUser.emailVerificationToken, null);
      assert.equal(finalUser.emailVerificationExpires, null);
    });

    it('מחזיר 401 INVALID_CREDENTIALS אם הסיסמה הנוכחית שגויה בבקשת שינוי מייל', async () => {
      const res = await fetch(`${baseUrl}/me/email-change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          newEmail: 'new.ayala@example.com',
          currentPassword: 'WrongPassword!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('מחזיר 409 EMAIL_ALREADY_EXISTS אם כתובת הדוא"ל החדשה תפוסה ע"י משתמש אחר', async () => {
      await mockUserRepository.createUser({
        name: 'משתמש קיים',
        email: 'taken@example.com',
        passwordHash: 'hashed',
      });

      const res = await fetch(`${baseUrl}/me/email-change`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          newEmail: 'taken@example.com',
          currentPassword: 'CurrentPass123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 409);
      assert.equal(body.error.code, 'EMAIL_ALREADY_EXISTS');
    });

    it('מחזיר 400 INVALID_OR_EXPIRED_TOKEN בעת אימות טוקן שגוי', async () => {
      const res = await fetch(`${baseUrl}/verify-email-change`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: 'bad_verification_token' }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
    });
  });
});