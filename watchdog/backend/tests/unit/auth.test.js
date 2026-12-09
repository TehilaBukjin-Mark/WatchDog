const { describe, it, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const express = require('express');

// --- Mock Repositories & Email Service (מאפשר הרצה מבודדת גם לפני מיזוג 2.1, 2.2 ו-3.4) ---
const usersStore = new Map();
let idCounter = 1;
let linkedInvitationsCalls = [];
let shouldFailInvitationLink = false;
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
    for (const existing of usersStore.values()) {
      if (existing.email === normalized) {
        const dupErr = new Error('Duplicate email');
        dupErr.code = 11000;
        throw dupErr;
      }
    }

    const now = new Date().toISOString();
    const user = {
      _id: `674f1a2b3c4d5e6f7a8b9c0${idCounter++}`,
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

  async findUserByResetTokenHash(tokenHash) {
    const now = new Date();
    for (const user of usersStore.values()) {
      if (
        user.resetPasswordToken === tokenHash &&
        user.resetPasswordExpires &&
        new Date(user.resetPasswordExpires) > now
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
  async linkPendingInvitationsByEmail(email, userId) {
    if (shouldFailInvitationLink) {
      throw new Error('Temporary DB error while linking invitations');
    }
    linkedInvitationsCalls.push({ email, userId });
    return 1;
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

const authRoutes = require('../../src/modules/auth/auth.routes');
const { errorMiddleware } = require('../../src/middlewares/error.middleware');

describe('Auth Endpoints (/api/v1/auth)', () => {
  let server;
  let baseUrl;

  before(async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/v1/auth', authRoutes);
    app.use(errorMiddleware);

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api/v1/auth`;
        resolve();
      });
    });
  });

  after(async () => {
    Module._load = originalLoad;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    usersStore.clear();
    idCounter = 1;
    linkedInvitationsCalls = [];
    shouldFailInvitationLink = false;
    sentEmails = [];
  });

  describe('POST /register', () => {
    it('רושם משתמש חדש, מצפין סיסמה, מקשר הזמנות ממתינות ומחזיר 201 ללא שדות רגישים', async () => {
      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: '  איילה ביטון  ',
          email: '  Ayala@Example.COM ',
          password: 'Password123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.ok(body.data.token);
      assert.equal(body.data.user.name, 'איילה ביטון');
      assert.equal(body.data.user.email, 'ayala@example.com');

      // וידוא שלא חוזרים סודות או טוקנים פנימיים
      assert.equal(body.data.user.passwordHash, undefined);
      assert.equal(body.data.user.resetPasswordToken, undefined);
      assert.equal(body.data.user.emailVerificationToken, undefined);

      // וידוא שהסיסמה הוצפנה ב-DB
      const storedUser = usersStore.get(body.data.user._id);
      assert.notEqual(storedUser.passwordHash, 'Password123!');
      assert.equal(await bcrypt.compare('Password123!', storedUser.passwordHash), true);

      // וידוא קריאה לקישור הזמנות ממתינות
      assert.equal(linkedInvitationsCalls.length, 1);
      assert.deepEqual(linkedInvitationsCalls[0], {
        email: 'ayala@example.com',
        userId: body.data.user._id,
      });
    });

    it('משלים הרשמה בהצלחה (201) גם אם קישור הזמנות ממתינות נכשל זמנית', async () => {
      shouldFailInvitationLink = true;

      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'דנה כהן',
          email: 'dana@example.com',
          password: 'Password123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 201);
      assert.equal(body.success, true);
      assert.ok(body.data.token);
    });

    it('מחזיר 409 EMAIL_ALREADY_EXISTS כאשר כתובת הדוא"ל כבר רשומה', async () => {
      await mockUserRepository.createUser({
        name: 'איילה',
        email: 'ayala@example.com',
        passwordHash: 'hashed',
      });

      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'איילה אחרת',
          email: 'AYALA@example.com',
          password: 'Password123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 409);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'EMAIL_ALREADY_EXISTS');
    });

    it('מחזיר 400 VALIDATION_ERROR כאשר הקלט אינו תקין (סיסמה קצרה / מייל שגוי)', async () => {
      const res = await fetch(`${baseUrl}/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'א',
          email: 'not-an-email',
          password: '123',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'VALIDATION_ERROR');
      assert.ok(Array.isArray(body.error.details));
      assert.equal(body.error.details.length >= 3, true);
    });
  });

  describe('POST /login', () => {
    beforeEach(async () => {
      const passwordHash = await bcrypt.hash('CorrectPass123!', 10);
      await mockUserRepository.createUser({
        name: 'איילה ביטון',
        email: 'ayala@example.com',
        passwordHash,
      });
    });

    it('מתחבר בהצלחה ומחזיר 200 עם JWT ופרטי משתמש נקיים', async () => {
      const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'AYALA@example.com',
          password: 'CorrectPass123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 200);
      assert.equal(body.success, true);
      assert.ok(body.data.token);
      assert.equal(body.data.user.email, 'ayala@example.com');
      assert.equal(body.data.user.passwordHash, undefined);
    });

    it('מחזיר 401 INVALID_CREDENTIALS עבור סיסמה שגויה', async () => {
      const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayala@example.com',
          password: 'WrongPassword!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });

    it('מחזיר 401 INVALID_CREDENTIALS זהה גם עבור מייל שאינו קיים', async () => {
      const res = await fetch(`${baseUrl}/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'unknown@example.com',
          password: 'CorrectPass123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 401);
      assert.equal(body.success, false);
      assert.equal(body.error.code, 'INVALID_CREDENTIALS');
    });
  });

  describe('POST /forgot-password & POST /reset-password', () => {
    let createdUserId;

    beforeEach(async () => {
      const passwordHash = await bcrypt.hash('OldPassword123!', 10);
      const user = await mockUserRepository.createUser({
        name: 'איילה ביטון',
        email: 'ayala@example.com',
        passwordHash,
      });
      createdUserId = user._id;
    });

    it('מחזיר 200 אחיד למייל קיים ולמייל לא קיים, ושומר Hash של הטוקן ב-DB', async () => {
      const resExisting = await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ayala@example.com' }),
      });
      const bodyExisting = await resExisting.json();

      const resNonExisting = await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'doesnotexist@example.com' }),
      });
      const bodyNonExisting = await resNonExisting.json();

      assert.equal(resExisting.status, 200);
      assert.equal(resNonExisting.status, 200);
      assert.equal(bodyExisting.message, bodyNonExisting.message);

      // נשלח מייל אחד בלבד למשתמש הקיים
      assert.equal(sentEmails.length, 1);
      assert.equal(sentEmails[0].to, 'ayala@example.com');

      const tokenMatch = sentEmails[0].text.match(/token=([a-f0-9]+)/);
      assert.ok(tokenMatch, 'קישור האיפוס במייל חייב להכיל טוקן');
      const rawToken = tokenMatch[1];

      // בדיקה שב-DB נשמר SHA-256 ולא הטוקן הגלוי
      const storedUser = usersStore.get(createdUserId);
      const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      assert.equal(storedUser.resetPasswordToken, expectedHash);
      assert.notEqual(storedUser.resetPasswordToken, rawToken);
    });

    it('מאפס סיסמה בהצלחה עם טוקן תקף ומונע שימוש חוזר באותו טוקן', async () => {
      await fetch(`${baseUrl}/forgot-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'ayala@example.com' }),
      });

      const rawToken = sentEmails[0].text.match(/token=([a-f0-9]+)/)[1];

      // איפוס סיסמה
      const resetRes = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawToken,
          newPassword: 'BrandNewPassword123!',
        }),
      });
      const resetBody = await resetRes.json();

      assert.equal(resetRes.status, 200);
      assert.equal(resetBody.success, true);

      // וידוא שהטוקן נמחק מה-DB והסיסמה החדשה עובדת
      const storedUser = usersStore.get(createdUserId);
      assert.equal(storedUser.resetPasswordToken, null);
      assert.equal(storedUser.resetPasswordExpires, null);
      assert.equal(await bcrypt.compare('BrandNewPassword123!', storedUser.passwordHash), true);

      // ניסיון שימוש חוזר באותו טוקן חייב להיכשל עם 400
      const reuseRes = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawToken,
          newPassword: 'AnotherPassword123!',
        }),
      });
      const reuseBody = await reuseRes.json();

      assert.equal(reuseRes.status, 400);
      assert.equal(reuseBody.error.code, 'INVALID_OR_EXPIRED_TOKEN');
    });

    it('מחזיר 400 INVALID_OR_EXPIRED_TOKEN כאשר הטוקן שגוי או פג תוקף', async () => {
      const res = await fetch(`${baseUrl}/reset-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: 'invalid_token_value',
          newPassword: 'BrandNewPassword123!',
        }),
      });

      const body = await res.json();
      assert.equal(res.status, 400);
      assert.equal(body.error.code, 'INVALID_OR_EXPIRED_TOKEN');
    });
  });
});