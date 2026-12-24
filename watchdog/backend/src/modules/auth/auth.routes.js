const express = require('express');
const { body, validationResult } = require('express-validator');
const { AppError } = require('../../utils/AppError');
const { isSupportedLanguage } = require('../../utils/localization');
const { authController } = require('./auth.controller');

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

const registerValidation = [
  body('name')
    .isString()
    .withMessage('Full name must be a string')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('Full name must contain between 2 and 100 characters'),
  body('email')
    .isString()
    .withMessage('Email address is required')
    .trim()
    .isEmail()
    .withMessage('Invalid email address'),
  body('password')
    .isString()
    .withMessage('Password is required')
    .isLength({ min: 8 })
    .withMessage('Password must contain at least 8 characters'),
  body('preferredLanguage')
    .optional()
    .custom(isSupportedLanguage)
    .withMessage('Preferred language must be en or he'),
  validateRequest,
];

const loginValidation = [
  body('email')
    .isString()
    .withMessage('Email address is required')
    .trim()
    .isEmail()
    .withMessage('Invalid email address'),
  body('password')
    .isString()
    .notEmpty()
    .withMessage('Password is required'),
  validateRequest,
];

const googleLoginValidation = [
  body('credential')
    .isString()
    .withMessage('Google credential must be a string')
    .bail()
    .trim()
    .isLength({ min: 1, max: 10000 })
    .withMessage('Invalid Google credential'),
  validateRequest,
];

const forgotPasswordValidation = [
  body('email')
    .isString()
    .withMessage('Email address is required')
    .trim()
    .isEmail()
    .withMessage('Invalid email address'),
  validateRequest,
];

const resetPasswordValidation = [
  body('token')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Reset token is required'),
  body('newPassword')
    .isString()
    .withMessage('New password is required')
    .isLength({ min: 8 })
    .withMessage('New password must contain at least 8 characters'),
  validateRequest,
];

router.post('/register', registerValidation, authController.register);
router.post('/login', loginValidation, authController.login);
router.post('/google', googleLoginValidation, authController.googleLogin);
router.post('/forgot-password', forgotPasswordValidation, authController.forgotPassword);
router.post('/reset-password', resetPasswordValidation, authController.resetPassword);

module.exports = router;
