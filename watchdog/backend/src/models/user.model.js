const { SUPPORTED_CURRENCIES, DEFAULT_CURRENCY } = require('../constants/currency.constants');
const mongoose = require('mongoose');
const {
  DEFAULT_AVATAR_ID,
  AVATAR_IDS,
} = require('../constants/avatars.constants.js');
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    avatarId: {
      type: String,
      trim: true,
      enum: AVATAR_IDS,
      default: DEFAULT_AVATAR_ID,
      required: true,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Invalid email format'],
    },
    passwordHash: {
      type: String,
      required: function () {
        return !this.googleId;
      },
      select: false,
    },

    googleId: {
      type: String,
      trim: true,
      minlength: 1,
      immutable: true,
    },
    emailNotificationsEnabled: {
      type: Boolean,
      required: true,
      default: true,
    },
    preferredLanguage: {
      type: String,
      enum: ['en', 'he'],
      required: true,
      default: 'en',
    },
    preferredCurrency: {
      type: String,
      enum: SUPPORTED_CURRENCIES,
      required: true,
      default: DEFAULT_CURRENCY,
    },
    resetPasswordToken: {
      type: String,
      default: null,
      select: false,
    },
    resetPasswordExpires: {
      type: Date,
      default: null,
      select: false,
    },
    pendingEmail: {
      type: String,
      default: null,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Invalid email format'],
    },
    emailVerificationToken: {
      type: String,
      default: null,
      select: false,
    },
    emailVerificationExpires: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        // strip sensitive auth and verification fields from json output
        delete ret.passwordHash;
        delete ret.googleId;
        delete ret.resetPasswordToken;
        delete ret.resetPasswordExpires;
        delete ret.emailVerificationToken;
        delete ret.emailVerificationExpires;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });
userSchema.index(
  { googleId: 1 },
  { unique: true, sparse: true }
);
userSchema.index({ resetPasswordToken: 1 }, { sparse: true });
userSchema.index({ emailVerificationToken: 1 }, { sparse: true });

const User = mongoose.model('User', userSchema, 'users');

module.exports = User;
