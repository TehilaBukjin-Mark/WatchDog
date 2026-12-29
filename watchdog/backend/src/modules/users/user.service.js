const { isSupportedCurrency } = require('../../constants/currency.constants');
const { AVATAR_IDS } = require('../../constants/avatars.constants.js');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const env = require('../../config/env');
const { AppError } = require('../../utils/AppError');
const { isSupportedLanguage, normalizeLanguage, accountEmail } = require('../../utils/localization');
const rawUserRepo = require('../../repositories/user.repository');
const { sanitizeUser, sendEmailIfAvailable } = require('../auth/auth.service');

const userRepository = rawUserRepo.userRepository || rawUserRepo;

const SALT_ROUNDS = 12;
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

const userService = {
  async getMe(userId) {
    const user = await userRepository.findUserById(userId);

    if (!user) {
      throw new AppError(
        404,
        'RESOURCE_NOT_FOUND',
        'User not found'
      );
    }

    return sanitizeUser(user);
  },

  async updateMe(userId, { name, emailNotificationsEnabled, preferredLanguage, preferredCurrency, avatarId }) {
    const updateFields = {};

    if (name !== undefined) {
      updateFields.name = name.trim();
    }

    if (emailNotificationsEnabled !== undefined) {
      updateFields.emailNotificationsEnabled = Boolean(
        emailNotificationsEnabled
      );
    }

    if (preferredLanguage !== undefined) {
      if (!isSupportedLanguage(preferredLanguage)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Preferred language must be en or he');
      }
      updateFields.preferredLanguage = preferredLanguage;
    }

    if (preferredCurrency !== undefined) {
      if (!isSupportedCurrency(preferredCurrency)) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Preferred currency must be ILS or USD'
        );
      }

      updateFields.preferredCurrency = preferredCurrency;
    }

    if (avatarId !== undefined) {
      if (
        typeof avatarId !== 'string' ||
        !AVATAR_IDS.includes(avatarId)
      ) {
        throw new AppError(
          400,
          'VALIDATION_ERROR',
          'Invalid avatar selection',
          [
            {
              field: 'avatarId',
              message: 'Please select a valid avatar',
            },
          ]
        );
      }

      updateFields.avatarId = avatarId;
    }

    const updatedUser = await userRepository.updateUserById(
      userId,
      updateFields
    );

    if (!updatedUser) {
      throw new AppError(
        404,
        'RESOURCE_NOT_FOUND',
        'User not found'
      );
    }

    return sanitizeUser(updatedUser);
  },

  async changePassword(userId, { currentPassword, newPassword }) {
    const user = await userRepository.findUserById(userId, {
      includeSecrets: true,
    });

    if (!user) {
      throw new AppError(
        404,
        'RESOURCE_NOT_FOUND',
        'User not found'
      );
    }

    if (user.googleId) {
      throw new AppError(
        403,
        'GOOGLE_MANAGED_ACCOUNT',
        'This action is not available for Google accounts'
      );
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.passwordHash
    );

    if (!isCurrentPasswordValid) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'The current password is incorrect'
      );
    }

    const passwordHash = await bcrypt.hash(
      newPassword,
      SALT_ROUNDS
    );

    await userRepository.updateUserById(userId, {
      passwordHash,
    });

    return {
      message: 'Password updated successfully',
    };
  },

  async requestEmailChange(userId, { newEmail, currentPassword }) {
    const normalizedNewEmail = newEmail.toLowerCase().trim();

    const user = await userRepository.findUserById(userId, {
      includeSecrets: true,
    });

    if (!user) {
      throw new AppError(
        404,
        'RESOURCE_NOT_FOUND',
        'User not found'
      );
    }

    if (user.googleId) {
      throw new AppError(
        403,
        'GOOGLE_MANAGED_ACCOUNT',
        'This action is not available for Google accounts'
      );
    }

    const isCurrentPasswordValid = await bcrypt.compare(
      currentPassword,
      user.passwordHash
    );

    if (!isCurrentPasswordValid) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'The current password is incorrect'
      );
    }

    if (normalizedNewEmail === user.email) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'The new email address is identical to the current email address',
        [
          {
            field: 'newEmail',
            message: 'The new email address must be different from the current email address',
          },
        ]
      );
    }

    const existingUser = await userRepository.findUserByEmail(
      normalizedNewEmail
    );

    if (existingUser) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'This email address is already registered'
      );
    }

    const rawToken = crypto.randomBytes(32).toString('hex');

    const tokenHash = crypto
      .createHash('sha256')
      .update(rawToken)
      .digest('hex');

    const emailVerificationExpires = new Date(
      Date.now() + EMAIL_VERIFY_TTL_MS
    );

    await userRepository.updateUserById(userId, {
      pendingEmail: normalizedNewEmail,
      emailVerificationToken: tokenHash,
      emailVerificationExpires,
    });

    const verifyUrl =
      `${env.clientUrl}/verify-email-change?token=${rawToken}`;

    await sendEmailIfAvailable({
      to: normalizedNewEmail,
      ...accountEmail('verifyEmail', verifyUrl, normalizeLanguage(user.preferredLanguage)),
    });

    return {
      pendingEmail: normalizedNewEmail,
    };
  },

  async verifyEmailChange({ token }) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(token.trim())
      .digest('hex');

    const user =
      await userRepository.findUserByEmailVerificationHash(
        tokenHash
      );

    if (!user || user.googleId || !user.pendingEmail) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'The email verification link is invalid or has expired'
      );
    }

    const existingUser = await userRepository.findUserByEmail(
      user.pendingEmail
    );

    if (
      existingUser &&
      existingUser._id.toString() !== user._id.toString()
    ) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'This email address is already registered'
      );
    }

    let updatedUser;

    try {
      // Atomically verify the token, update the email,
      // and invalidate the token to prevent concurrent reuse.
      updatedUser =
        await userRepository.consumeEmailVerificationToken(
          tokenHash,
          user.pendingEmail
        );
    } catch (err) {
      if (err && err.code === 11000) {
        throw new AppError(
          409,
          'EMAIL_ALREADY_EXISTS',
          'This email address is already registered'
        );
      }

      throw err;
    }

    // The token may have expired, been replaced,
    // or been consumed by another concurrent request.
    if (!updatedUser) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'The email verification link is invalid or has expired'
      );
    }

    return {
      email: updatedUser.email,
    };
  },
};

module.exports = { userService };
