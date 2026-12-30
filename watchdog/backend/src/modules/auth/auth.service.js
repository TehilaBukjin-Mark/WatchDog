const { normalizeCurrency } = require('../../constants/currency.constants');
const { DEFAULT_AVATAR_ID } = require('../../constants/avatars.constants.js');
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const env = require('../../config/env');
const { AppError } = require('../../utils/AppError');
const { normalizeLanguage, isSupportedLanguage, accountEmail } = require('../../utils/localization');
const { verifyGoogleCredential } = require('../../services-shared/google-auth.service');
const rawUserRepo = require('../../repositories/user.repository');
const rawSubRepo = require('../../repositories/subscription.repository');

const userRepository = rawUserRepo.userRepository || rawUserRepo;
const subscriptionRepository = rawSubRepo.subscriptionRepository || rawSubRepo;

const SALT_ROUNDS = 12;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // One hour

const sanitizeUser = (user) => ({
  _id: user._id,
  name: user.name,
  avatarId: user.avatarId ?? DEFAULT_AVATAR_ID,
  email: user.email,
  emailNotificationsEnabled: user.emailNotificationsEnabled,
  pendingEmail: user.pendingEmail ?? null,
  preferredLanguage: normalizeLanguage(user.preferredLanguage),
  preferredCurrency: normalizeCurrency(user.preferredCurrency),
  authProvider: user.googleId ? 'google' : 'local',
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
    const emailModule = require('../../services-shared/email.service');
    const emailService = emailModule.emailService || emailModule;

    if (typeof emailService.sendEmail === 'function') {
      await emailService.sendEmail(payload);
    }
  } catch (err) {
    // Email delivery is implemented in Issue 3.4.
    // Allow requests to succeed if the email module is unavailable.
    if (err.code !== 'MODULE_NOT_FOUND') {
      throw err;
    }
  }
};

const processPendingInvitations = async (newUser, normalizedEmail) => {
    // Link pending shared subscription invitations without changing their status.
    try {
      const userId = newUser._id.toString();

      await subscriptionRepository.linkPendingInvitationsByEmail(
        normalizedEmail,
        userId
      );

      const pendingSubscriptions =
        await subscriptionRepository.findPendingInvitationsByUserId(userId);

      const { notifyParticipantsSafely } =
        require('../../services-shared/shared-notification.service');

      for (const subscription of pendingSubscriptions) {
        const participants = subscription.participants.filter(
          (participant) =>
            String(participant.userId) === userId &&
            participant.invitationStatus === 'Pending'
        );

        const { buildSharedInviteContent } = require(
          '../shared-subscriptions/shared-subscription.service'
        );
        const inviteContent = buildSharedInviteContent(subscription);

        await notifyParticipantsSafely({
          subscriptionId: String(subscription._id),
          participants,
          invitationStatuses: ['Pending'],
          type: 'SharedInvite',
          title: 'Shared subscription invitation',
          message: inviteContent.message,
          subscriptionName: inviteContent.subscriptionName,
          formattedTotal: inviteContent.formattedTotal,
          eventTimestamp: `registration:${userId}`,
        });
      }
    } catch (invitationError) {
      // Invitation processing failures should not prevent registration.
      console.error('Failed to process pending invitations', invitationError);
    }


};
const authService = {
  async register({ name, email, password, preferredLanguage }) {
    if (preferredLanguage !== undefined && !isSupportedLanguage(preferredLanguage)) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Preferred language must be en or he');
    }
    const normalizedEmail = email.toLowerCase().trim();
    const trimmedName = name.trim();

    const existingUser = await userRepository.findUserByEmail(normalizedEmail);

    if (existingUser) {
      throw new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'This email address is already registered'
      );
    }

    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    let newUser;

    try {
      newUser = await userRepository.createUser({
        name: trimmedName,
        email: normalizedEmail,
        passwordHash,
        ...(preferredLanguage !== undefined && { preferredLanguage }),
      });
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

    await processPendingInvitations(newUser, normalizedEmail);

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
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password'
      );
    }

    const isPasswordValid = await bcrypt.compare(password, user.passwordHash);

    if (!isPasswordValid) {
      throw new AppError(
        401,
        'INVALID_CREDENTIALS',
        'Invalid email or password'
      );
    }

    const token = generateAccessToken(user._id);

    return {
      token,
      user: sanitizeUser(user),
    };
  },

  async googleLogin({ credential, preferredLanguage }) {
    const identity = await verifyGoogleCredential(credential);

    const emailConflict = () =>
      new AppError(
        409,
        'EMAIL_ALREADY_EXISTS',
        'This email is already registered. Please use your original sign-in method.'
      );

    let user = await userRepository.findUserByGoogleId(
      identity.googleId
    );

    if (!user) {
      const existingUser = await userRepository.findUserByEmail(
        identity.email
      );

      if (existingUser) {
        // Handle a concurrent Google registration.
        user = await userRepository.findUserByGoogleId(
          identity.googleId
        );

        if (!user) {
          throw emailConflict();
        }
      }
    }

    if (!user) {
      try {
        user = await userRepository.createUser({
          name: identity.name,
          email: identity.email,
          googleId: identity.googleId,
          // Only a newly created account inherits the request language.
          preferredLanguage: normalizeLanguage(preferredLanguage),
        });

        await processPendingInvitations(user, identity.email);
      } catch (err) {
        if (err?.code !== 11000) {
          throw err;
        }

        // A concurrent request may have created this account.
        user = await userRepository.findUserByGoogleId(
          identity.googleId
        );

        if (!user) {
          throw emailConflict();
        }
      }
    }

    if (user.email !== identity.email) {
      throw new AppError(
        409,
        'GOOGLE_EMAIL_CHANGED',
        'Your Google email has changed. Please contact support.'
      );
    }

    return {
      token: generateAccessToken(user._id),
      user: {
        ...sanitizeUser(user),
        authProvider: 'google',
      },
    };
  },

  async forgotPassword({ email }) {
    const normalizedEmail = email.toLowerCase().trim();
    const user = await userRepository.findUserByEmail(normalizedEmail);

    if (user && !user.googleId) {
      const rawToken = crypto.randomBytes(32).toString('hex');

      const tokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      const resetPasswordExpires = new Date(
        Date.now() + RESET_TOKEN_TTL_MS
      );

      await userRepository.updateUserById(user._id, {
        resetPasswordToken: tokenHash,
        resetPasswordExpires,
      });

      const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;

      try {
          await sendEmailIfAvailable({
            to: user.email,
            ...accountEmail('passwordReset', resetUrl, normalizeLanguage(user.preferredLanguage)),
          });
        } catch (_err) {
          // Preserve the generic response without exposing sensitive data.
          console.error('Failed to send password reset email');
        }
    }

    // Return the same response to prevent email enumeration.
    return {
      message: 'If the email exists, a password reset link has been sent',
    };
  },

  async resetPassword({ token, newPassword }) {
    const tokenHash = crypto
      .createHash('sha256')
      .update(token.trim())
      .digest('hex');

    // Reject invalid or expired tokens before performing expensive hashing.
    const user = await userRepository.findUserByResetTokenHash(tokenHash);

    if (!user || user.googleId) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'The password reset link is invalid or has expired'
      );
    }

    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);

    // Atomically validate and consume the token while updating the password.
    // This prevents concurrent requests from reusing the same token.
    const updatedUser = await userRepository.consumeResetToken(
      tokenHash,
      passwordHash
    );

    if (!updatedUser) {
      throw new AppError(
        400,
        'INVALID_OR_EXPIRED_TOKEN',
        'The password reset link is invalid or has expired'
      );
    }

    return {
      message: 'Password reset successfully',
    };
  },
};

module.exports = { authService, sanitizeUser, sendEmailIfAvailable };
