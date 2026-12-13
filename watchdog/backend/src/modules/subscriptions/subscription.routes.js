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
      new AppError(400, 'VALIDATION_ERROR', 'נתוני הבקשה אינם תקינים', details)
    );
  }
  return next();
};

const subscriptionIdValidation = [
  param('id').isMongoId().withMessage('מזהה מנוי אינו תקין'),
];

const listQueryValidation = [
  query('status')
    .optional()
    .isIn(STATUSES)
    .withMessage('סטטוס סינון לא תקין'),
  query('category')
    .optional()
    .isIn(CATEGORIES)
    .withMessage('קטגוריית סינון לא תקינה'),
  query('search')
    .optional()
    .isString()
    .withMessage('מחרוזת חיפוש לא תקינה'),
];

const offerValidation = [
  body('offer')
    .optional({ nullable: true })
    .custom((value) => value === null || (typeof value === 'object' && !Array.isArray(value)))
    .withMessage('שדה offer חייב להיות אובייקט או null'),
  body('offer.type')
    .if(body('offer').isObject())
    .isIn(['freeTrial', 'introductoryPrice'])
    .withMessage('סוג ההטבה חייב להיות freeTrial או introductoryPrice'),
  body('offer.startDate')
    .if(body('offer').isObject())
    .optional()
    .isISO8601()
    .withMessage('offer.startDate חייב להיות תאריך תקין'),
  body('offer.endDate')
    .if(body('offer').isObject())
    .optional({ nullable: true })
    .isISO8601()
    .withMessage('offer.endDate חייב להיות תאריך תקין'),
  body('offer.durationDays')
    .if(body('offer').isObject())
    .optional()
    .isInt({ min: 1 })
    .withMessage('offer.durationDays חייב להיות מספר שלם חיובי'),
  body('offer.price')
    .if(body('offer').isObject())
    .optional()
    .isFloat({ min: 0 })
    .withMessage('offer.price חייב להיות מספר אי-שלילי'),
  body('offer.currency')
    .if(body('offer').isObject())
    .optional()
    .isIn(CURRENCIES)
    .withMessage('offer.currency חייב להיות ILS או USD'),
  body('offer.frequency')
    .if(body('offer').isObject())
    .optional()
    .isIn(FREQUENCIES)
    .withMessage('offer.frequency אינו תקין'),
];

const createSubscriptionValidation = [
  body('name')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('שם המנוי נדרש'),
  body('category')
    .optional()
    .isIn(CATEGORIES)
    .withMessage('קטגוריה לא תקינה'),
  body('icon')
    .optional({ nullable: true })
    .isString()
    .withMessage('אייקון חייב להיות מחרוזת'),
  body('price')
    .isFloat({ min: 0 })
    .withMessage('מחיר המנוי חייב להיות מספר אי-שלילי'),
  body('currency')
    .isIn(CURRENCIES)
    .withMessage('המטבע חייב להיות ILS או USD'),
  body('frequency')
    .optional()
    .isIn(FREQUENCIES)
    .withMessage('תדירות חיוב לא תקינה'),
  body('installmentsCount')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('installmentsCount חייב להיות מספר שלם בין 1 ל-12'),
  body('originalBillingDate')
    .isISO8601()
    .withMessage('תאריך חיוב מקורי חייב להיות בפורמט ISO 8601'),
  body('participantEmails')
    .optional()
    .isArray()
    .withMessage('participantEmails חייב להיות מערך'),
  body('participantEmails.*')
    .optional()
    .isEmail()
    .withMessage('כתובת דוא"ל של משתתף אינה תקינה'),
  ...offerValidation,
];

const updateSubscriptionValidation = [
  ...subscriptionIdValidation,
  body('name')
    .optional()
    .isString()
    .trim()
    .notEmpty()
    .withMessage('שם המנוי אינו יכול להיות ריק'),
  body('category')
    .optional()
    .isIn(CATEGORIES)
    .withMessage('קטגוריה לא תקינה'),
  body('icon')
    .optional({ nullable: true })
    .isString()
    .withMessage('אייקון חייב להיות מחרוזת'),
  body('price')
    .optional()
    .isFloat({ min: 0 })
    .withMessage('מחיר המנוי חייב להיות מספר אי-שלילי'),
  body('currency')
    .optional()
    .isIn(CURRENCIES)
    .withMessage('המטבע חייב להיות ILS או USD'),
  body('frequency')
    .optional()
    .isIn(FREQUENCIES)
    .withMessage('תדירות חיוב לא תקינה'),
  body('installmentsCount')
    .optional()
    .isInt({ min: 1, max: 12 })
    .withMessage('installmentsCount חייב להיות מספר שלם בין 1 ל-12'),
  body('originalBillingDate')
    .optional()
    .isISO8601()
    .withMessage('תאריך חיוב מקורי חייב להיות בפורמט ISO 8601'),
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