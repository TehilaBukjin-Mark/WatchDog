const mongoose = require('mongoose');

const CURRENCY_ENUM = ['ILS', 'USD'];
const FREQUENCY_ENUM = ['daily', 'weekly', 'monthly', 'yearly', 'biennial'];
const CATEGORY_ENUM = [
  'Streaming',
  'Music',
  'Cloud',
  'Software',
  'Fitness',
  'Gaming',
  'News',
  'Other',
];
const STATUS_ENUM = ['Active', 'Trial', 'Introductory', 'Canceled'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;



const offerSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: ['freeTrial', 'introductoryPrice'],
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
        type: Date,
        required: true,
        validate: {
          validator(value) {
            if (!this.startDate || !value) {
              return true;
            }
            return value >= this.startDate;
          },
          message: 'offer.endDate must be on or after offer.startDate',
        },
    },
    price: {
      type: Number,
      default: 0,
      min: 0,
    },
    currency: {
      type: String,
      enum: CURRENCY_ENUM,
    },
    frequency: {
      type: String,
      enum: FREQUENCY_ENUM,
    },
  },
  { _id: false }
);

const participantSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: [EMAIL_REGEX, 'Invalid email format'],
    },
    invitationStatus: {
      type: String,
      required: true,
      enum: ['Pending', 'Accepted'],
    },
    paymentStatus: {
      type: String,
      required: true,
      enum: ['Paid', 'Unpaid'],
      default: 'Unpaid',
    },
    paidAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const subscriptionSchema = new mongoose.Schema(
  {
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    category: {
      type: String,
      required: true,
      enum: CATEGORY_ENUM,
      default: 'Other',
    },
    icon: {
      type: String,
      default: null,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      required: true,
      enum: CURRENCY_ENUM,
    },
    frequency: {
      type: String,
      required: true,
      enum: FREQUENCY_ENUM,
      default: 'monthly',
    },
    installmentsCount: {
        type: Number,
        required: true,
        min: 1,
        default: 1,
        validate: {
          validator: Number.isInteger,
          message: 'installmentsCount must be an integer',
        },
    },
    originalBillingDate: {
      type: Date,
      required: true,
    },
    nextBillingDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: STATUS_ENUM,
      default: 'Active',
    },
    offer: {
      type: offerSchema,
      default: null,
    },
    lastCompletedOffer: {
      type: offerSchema,
      default: null,
    },
    participants: {
      type: [participantSchema],
      default: [],
    },
    hiddenForUserIds: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      }],
      default: [],
    },
    canceledAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

subscriptionSchema.index({ ownerUserId: 1 });
subscriptionSchema.index({ 'participants.userId': 1 });
subscriptionSchema.index({ 'participants.email': 1 });
subscriptionSchema.index({ status: 1, nextBillingDate: 1 });
subscriptionSchema.index({ status: 1, 'offer.endDate': 1 });
// auto delete canceled subscriptions after 30 days
subscriptionSchema.index(
  { canceledAt: 1 },
  { expireAfterSeconds: 2592000, sparse: true }
);

const Subscription = mongoose.model('Subscription', subscriptionSchema, 'subscriptions');

module.exports = Subscription;