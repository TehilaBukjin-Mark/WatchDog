const express = require('express');
const { body, param, query, validationResult } = require('express-validator');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const { AppError } = require('../../utils/AppError');
const { subscriptionController } = require('./subscription.controller');
const sharedSubscriptionRoutes = require('../shared-subscriptions/shared-subscription.routes');

const router = express.Router();

const CATEGORIES = [
  'Streaming',
  'Music',
  'Cloud',
  'Software',
  'Fitness',
  'Gaming',
  'News',
  'Other',
];
const CURRENCIES = ['ILS', 'USD'];
const FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly', 'biennial'];
const STATUSES = ['Active', 'Trial', 'Introductory', 'Canceled'];

const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const details = errors.array().map((err) => ({
      field: err.path,
      message: err.msg,
    }));
    return next(
      new AppError(400, 'VALIDATION_ERROR', 'Invalid input data', details)
    );
  }
  return next();
};

const subscriptionIdValidation = [
  param('id').isMongoId().withMessage('Invalid subscription ID'),
];

const listQueryValidation = [
  query('status')
    .optional()
    .isIn(STATUSES)
    .withMessage('Invalid status filter'),
  query('category')
    .optional()
    .isIn(CATEGORIES)
    .withMessage('Invalid category filter'),
  query('search')
    .optional()
    .isString()
    .withMessage('Search must be a string'),
];

const offerValidation = [
  body('offer')
    .optional({ nullable: true })
    .custom((value) => value === null || (typeof value === 'object' && !Array.isArray(value)))
    .withMessage('offer must be an object or null'),
  body('offer.type')
    .if(body('offer').isObject())
    .isIn(['freeTrial', 'introductoryPrice'])
    .withMessage('Offer type must be freeTrial or introductoryPrice'),
  body('offer.startDate')
    .if(body('offer').isObject())
    .optional()
    .isISO8601()
    .withMessage('offer.startDate must be a valid ISO 8601 date'),
  body('offer.endDate')
    .if(body('offer').isObject())
    .optional({ nullable: true })
    .isISO8601()
    .withMessage('offer.endDate must be a valid ISO 8601 date'),
  body('offer.durationDays')
    .if(body('offer').isObject())
    .optional()
    .isInt({ min: 1 })
    .withMessage('offer.durationDays must be a positive integer'),
  body('offer.price')
    .if(body('offer').isObject())
    .optional()
    .isFloat({ min: 0 })
    .withMessage('offer.price must be greater than or equal to 0'),
  body('offer.currency')
    .if(body('offer').isObject())
    .optional()
    .isIn(CURRENCIES)
    .withMessage('offer.currency must be ILS or USD'),
  body('offer.frequency')
    .if(body('offer').isObject())
    .optional()
    .isIn(FREQUENCIES)
    .withMessage('Invalid offer.frequency'),
];

const createSubscriptionValidation = [
  body('name')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Subscription name is required'),
  body('category')
    .optional()
    .isIn(CATEGORIES)
    .withMessage('Invalid subscription category'),
  body('icon')
    .optional({ nullable: true })
    .isString()
    .withMessage('Icon must be a string'),
  body('price')
    .isFloat({ min: 0 })
    .withMessage('Price must be greater than or equal to 0'),
  body('currency')
    .isIn(CURRENCIES)
    .withMessage('Currency must be ILS or USD'),
  body('frequency')
    .optional()
    .isIn(FREQUENCIES)
    .withMessage('Invalid billing frequency'),
  body('installmentsCount')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('installmentsCount must be an integer between 1 and 12'),
  body('originalBillingDate')
    .isISO8601()
    .withMessage('originalBillingDate must be a valid ISO 8601 date'),
  body('participantEmails')
    .optional()
    .isArray()
    .withMessage('participantEmails must be an array'),
  body('participantEmails.*')
    .optional()
    .isEmail()
    .withMessage('Invalid participant email address'),
  ...offerValidation,
];

const updateSubscriptionValidation = [
  ...subscriptionIdValidation,
  body('name')
    .optional()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Subscription name cannot be empty'),
  body('category')
    .optional()
    .isIn(CATEGORIES)
    .withMessage('Invalid subscription category'),
  body('icon')
    .optional({ nullable: true })
    .isString()
    .withMessage('Icon must be a string'),
  body('price')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('Price must be greater than or equal to 0'),
  body('currency')
    .optional()
    .isIn(CURRENCIES)
    .withMessage('Currency must be ILS or USD'),
  body('frequency')
    .optional()
    .isIn(FREQUENCIES)
    .withMessage('Invalid billing frequency'),
  body('installmentsCount')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('installmentsCount must be an integer between 1 and 12'),
  body('originalBillingDate')
    .optional()
    .isISO8601()
    .withMessage('originalBillingDate must be a valid ISO 8601 date'),
  ...offerValidation,
];

router.use(authMiddleware);
router.use('/', sharedSubscriptionRoutes);

router.get(
  '/',
  listQueryValidation,
  handleValidationErrors,
  subscriptionController.listSubscriptions
);

router.get(
  '/:id',
  subscriptionIdValidation,
  handleValidationErrors,
  subscriptionController.getSubscriptionById
);

router.post(
  '/',
  createSubscriptionValidation,
  handleValidationErrors,
  subscriptionController.createSubscription
);

router.put(
  '/:id',
  updateSubscriptionValidation,
  handleValidationErrors,
  subscriptionController.updateSubscription
);

router.patch(
  '/:id/cancel',
  subscriptionIdValidation,
  handleValidationErrors,
  subscriptionController.cancelSubscription
);

router.delete(
  '/:id',
  subscriptionIdValidation,
  handleValidationErrors,
  subscriptionController.deleteSubscription
);

module.exports = router;