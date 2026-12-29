const { isSupportedCurrency } = require('../../constants/currency.constants');
const express = require('express');
const { body, validationResult } = require('express-validator');
const { AppError } = require('../../utils/AppError');
const { isSupportedLanguage } = require('../../utils/localization');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const { userController } = require('./user.controller');

const router = express.Router();

const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const details = errors.array().map((err) => ({
      field: err.path,
      message: err.msg,
    }));
    return next(new AppError(400, 'VALIDATION_ERROR', 'Invalid input data', details));
  }
  return next();
};

const updateMeValidation = [
  body('name')
    .optional()
    .isString()
    .withMessage('Full name must be a string')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must contain between 2 and 100 characters'),
  body('emailNotificationsEnabled')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('Email notification preference must be a boolean'),
  body('preferredLanguage')
    .optional()
    .custom(isSupportedLanguage)
    .withMessage('Preferred language must be en or he'),
  body('preferredCurrency')
    .optional()
    .custom(isSupportedCurrency)
    .withMessage('Preferred currency must be ILS or USD'),
  body().custom((value, { req }) => {
    if (req.body.name === undefined && req.body.emailNotificationsEnabled === undefined && req.body.preferredLanguage === undefined && req.body.preferredCurrency === undefined && req.body.avatarId === undefined) {
      throw new Error('At least one field must be provided (name, emailNotificationsEnabled, preferredLanguage, preferredCurrency or avatarId)');
    }
    return true;
  }),
  validateRequest,
];

const changePasswordValidation = [
  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('Current password is required'),
  body('newPassword')
    .isString()
    .withMessage('New password is required')
    .isLength({ min: 8 })
    .withMessage('New password must contain at least 8 characters')
    .custom((value, { req }) => {
      if (value === req.body.currentPassword) {
        throw new Error('New password must be different from the current password');
      }
      return true;
    }),
  validateRequest,
];

const requestEmailChangeValidation = [
  body('newEmail')
    .isString()
    .withMessage('New email address is required')
    .trim()
    .isEmail()
    .withMessage('Invalid new email address'),
  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('Current password is required'),
  validateRequest,
];

const verifyEmailChangeValidation = [
  body('token')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Verification token is required'),
  validateRequest,
];

router.get('/me', authMiddleware, userController.getMe);
router.patch('/me', authMiddleware, updateMeValidation, userController.updateMe);
router.patch('/me/password', authMiddleware, changePasswordValidation, userController.changePassword);
router.post('/me/email-change', authMiddleware, requestEmailChangeValidation, userController.requestEmailChange);
router.post('/verify-email-change', verifyEmailChangeValidation, userController.verifyEmailChange);

module.exports = router;
