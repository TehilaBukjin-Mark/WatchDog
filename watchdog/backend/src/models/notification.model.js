
const mongoose = require('mongoose');

const NOTIFICATION_TYPES = [
  'SubscriptionBilling',
  'OfferEnding',
  'WarrantyExpiring',
  'SharedInvite',
  'SharedUpdate',
];

const RELATED_ENTITY_TYPES = [
  'Subscription',
  'Product',
];

const NOTIFICATION_TTL_SECONDS = 7 * 24 * 60 * 60;

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    type: {
      type: String,
      required: true,
      enum: NOTIFICATION_TYPES,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
    relatedEntityId: {
        type: mongoose.Schema.Types.ObjectId,
        default: null,
        required: function () {
            return this.relatedEntityType != null;
        },
        },
        relatedEntityType: {
        type: String,
        enum: RELATED_ENTITY_TYPES,
        default: null,
        required: function () {
            return this.relatedEntityId != null;
        },
    },
    dedupKey: {
      type: String,
      trim: true,
      validate: {
        validator: (value) =>
          typeof value === 'string' && value.length > 0,
        message: 'dedupKey must be a non-empty string',
      },
    },
    schedulerTracked: { type: Boolean },
    emailSent: {
      type: Boolean,
      required: true,
      default: false,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: {
      createdAt: true,
      updatedAt: false,
    },
  }
);

notificationSchema.index({ userId: 1, createdAt: -1 });

notificationSchema.index(
  { dedupKey: 1 },
  { unique: true, sparse: true }
);

notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: NOTIFICATION_TTL_SECONDS }
);

const Notification = mongoose.model(
  'Notification',
  notificationSchema,
  'notifications'
);

module.exports = Notification;
