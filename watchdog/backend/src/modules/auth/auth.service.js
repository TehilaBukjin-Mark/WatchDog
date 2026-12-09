const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { AppError } = require('../../utils/AppError');
const rawUserRepo = require('../../repositories/user.repository');
const rawSubRepo = require('../../repositories/subscription.repository');

const userRepository = rawUserRepo.userRepository || rawUserRepo;
const subscriptionRepository = rawSubRepo.subscriptionRepository || rawSubRepo;

const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // שעה אחת

const sanitizeUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  emailNotificationsEnabled: user.emailNotificationsEnabled,
  pendingEmail: user.pendingEmail ?? null,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
});

const generateAccessToken = (userId) =>
  jwt.sign({ userId: userId.toString() }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });

const sendEmailIfAvailable = async (payload) => {
  try {
    // eslint-disable-next-line global-require
    const emailModule = require('../../services/email.service');
    const emailService = emailModule.emailService || emailModule;
    if (typeof emailService.sendEmail === 'function') {
      await emailService.sendEmail(payload);
    }
  } catch (err) {
    // email.service.js ממומש ב-Issue 3.4 — לא מכשילים את הבקשה אם השלד עדיין ריק
    if (err.code !== 'MODULE_NOT_FOUND') {
      throw err;
    }
  }
};

const authService = {
  async register({ name, email, password }) {
    const normalizedEmail = email.toLowerCase().trim();
    const trimmedName = name.trim();

    const existingUser = await userRepository.findUserByEmail(normalizedEmail);
    if (existingUser) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת הדוא"ל כבר רשומה במערכת');
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    let newUser;
    try {
      newUser = await userRepository.createUser({
        name: trimmedName,
        email: normalizedEmail,
        passwordHash,
      });
    } catch (err) {
      if (err && err.code === 11000) {
        throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת הדוא"ל כבר רשומה במערכת');
      }
      throw err;
    }

    // קישור אוטומטי של הזמנות מנויים משותפים הממתינות למייל החדש (מבלי לשנות invitationStatus)
    try {
      await subscriptionRepository.linkPendingInvitationsByEmail(
        normalizedEmail,
        newUser._id.toString()
      );
    } catch (_linkErr) {
      // המשתמש כבר נוצר; כשל זמני בקישור הזמנות לא יכשיל את ההרשמה
    }

    const token = generateAccessToken(newUser._id);

    return {
      token,
      user: sanitizeUser(newUser),
    };
  },

  async login({ email, password }) {
    const normalizedEmail = email.toLowerCase().trim();

    const user = await userRepository.findUserByEmail(normalizedEmail, {
      includeSecrets: true,
    });

    if (!user || !user.passwordHash) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'כתובת דוא"ל או סיסמה שגויים');
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
    if (!isPasswordValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'כתובת דוא"ל או סיסמה שגויים');
    }

    const token = generateAccessToken(user._id);

    return {
      token,
      user: sanitizeUser(user),
    };
  },

  async forgotPassword({ email }) {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await userRepository.findUserByEmail(normalizedEmail);

    if (user) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
      const resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);

      await userRepository.updateUserById(user._id, {
        resetPasswordToken: tokenHash,
        resetPasswordExpires,
      });

      const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
      await sendEmailIfAvailable({
        to: user.email,
        subject: 'איפוס סיסמה - WatchDog',
        text: `לאיפוס הסיסמה שלך היכנס לקישור הבא: ${resetUrl}`,
      });
    }

    // מחזיר תמיד תשובה זהה (200) למניעת חשיפת קיום כתובת מייל במערכת
    return {
      message: 'אם הכתובת קיימת במערכת, נשלח אליה קישור לאיפוס סיסמה',
    };
  },

  async resetPassword({ token, newPassword }) {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const user = await userRepository.findUserByResetTokenHash(tokenHash);

    if (!user) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'קישור איפוס הסיסמה אינו תקין או שפג תוקפו'
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    await userRepository.updateUserById(user._id, {
      passwordHash,
      resetPasswordToken: null,
      resetPasswordExpires: null,
    });

    return {
      message: 'הסיסמה אופסה בהצלחה',
    };
  },
};

module.exports = { authService, sanitizeUser, sendEmailIfAvailable };