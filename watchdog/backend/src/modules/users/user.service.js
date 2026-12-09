const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../../config/env');
const { AppError } = require('../../utils/AppError');
const rawUserRepo = require('../../repositories/user.repository');
const { sanitizeUser, sendEmailIfAvailable } = require('../auth/auth.service');

const userRepository = rawUserRepo.userRepository || rawUserRepo;

const SALT_ROUNDS = 12;
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 שעות

const userService = {
  async getMe(userId) {
    const user = await userRepository.findUserById(userId);
    if (!user) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'המשתמש לא נמצא');
    }

    return sanitizeUser(user);
  },

  async updateMe(userId, { name, emailNotificationsEnabled }) {
    const updateFields = {};

    if (name !== undefined) {
      updateFields.name = name.trim();
    }
    if (emailNotificationsEnabled !== undefined) {
      updateFields.emailNotificationsEnabled = Boolean(emailNotificationsEnabled);
    }

    const updatedUser = await userRepository.updateUserById(userId, updateFields);
    if (!updatedUser) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'המשתמש לא נמצא');
    }

    return sanitizeUser(updatedUser);
  },

  async changePassword(userId, { currentPassword, newPassword }) {
    const user = await userRepository.findUserById(userId, { includeSecrets: true });
    if (!user) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'המשתמש לא נמצא');
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isCurrentPasswordValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'הסיסמה הנוכחית שגויה');
    }

    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await userRepository.updateUserById(userId, { passwordHash });

    return {
      message: 'הסיסמה עודכנה בהצלחה',
    };
  },

  async requestEmailChange(userId, { newEmail, currentPassword }) {
    const normalizedNewEmail = newEmail.toLowerCase().trim();

    const user = await userRepository.findUserById(userId, { includeSecrets: true });
    if (!user) {
      throw new AppError(404, 'RESOURCE_NOT_FOUND', 'המשתמש לא נמצא');
    }

    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isCurrentPasswordValid) {
      throw new AppError(401, 'INVALID_CREDENTIALS', 'הסיסמה הנוכחית שגויה');
    }

    if (normalizedNewEmail === user.email) {
      throw new AppError(400, 'VALIDATION_ERROR', 'כתובת הדוא"ל החדשה זהה לכתובת הנוכחית', [
        { field: 'newEmail', message: 'כתובת הדוא"ל החדשה חייבת להיות שונה מהכתובת הנוכחית' },
      ]);
    }

    const existingUser = await userRepository.findUserByEmail(normalizedNewEmail);
    if (existingUser) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת הדוא"ל כבר רשומה במערכת');
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
    const emailVerificationExpires = new Date(Date.now() + EMAIL_VERIFY_TTL_MS);

    await userRepository.updateUserById(userId, {
      pendingEmail: normalizedNewEmail,
      emailVerificationToken: tokenHash,
      emailVerificationExpires,
    });

    const verifyUrl = `${env.clientUrl}/verify-email-change?token=${rawToken}`;
    await sendEmailIfAvailable({
      to: normalizedNewEmail,
      subject: 'אימות כתובת דוא"ל חדשה - WatchDog',
      text: `לאימות כתובת הדוא"ל החדשה שלך היכנס לקישור הבא: ${verifyUrl}`,
    });

    return {
      pendingEmail: normalizedNewEmail,
    };
  },

  async verifyEmailChange({ token }) {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');
    const user = await userRepository.findUserByEmailVerificationHash(tokenHash);

    if (!user || !user.pendingEmail) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'קישור אימות הדוא"ל אינו תקין או שפג תוקפו'
      );
    }

    const existingUser = await userRepository.findUserByEmail(user.pendingEmail);
    if (existingUser && existingUser._id.toString() !== user._id.toString()) {
      throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת הדוא"ל כבר רשומה במערכת');
    }

    let updatedUser;
    try {
      updatedUser = await userRepository.updateUserById(user._id, {
        email: user.pendingEmail,
        pendingEmail: null,
        emailVerificationToken: null,
        emailVerificationExpires: null,
      });
    } catch (err) {
      if (err && err.code === 11000) {
        throw new AppError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת הדוא"ל כבר רשומה במערכת');
      }
      throw err;
    }

    return {
      email: updatedUser.email,
    };
  },
};

module.exports = { userService };