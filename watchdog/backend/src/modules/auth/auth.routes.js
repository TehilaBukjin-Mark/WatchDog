const express = require('express');
const { body, validationResult } = require('express-validator');
const { AppError } = require('../../utils/AppError');
const { authController } = require('./auth.controller');

const router = express.Router();

const validateRequest = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const details = errors.array().map((err) => ({
      field: err.path,
      message: err.msg,
    }));
    return next(new AppError(400, 'VALIDATION_ERROR', 'נתוני הקלט אינם תקינים', details));
  }
  return next();
};

const registerValidation = [
  body('name')
    .isString()
    .withMessage('שם מלא חייב להיות מחרוזת')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('שם מלא חייב להכיל בין 2 ל-100 תווים'),
  body('email')
    .isString()
    .withMessage('כתובת דוא"ל חובה')
    .trim()
    .isEmail()
    .withMessage('כתובת דוא"ל אינה תקינה'),
  body('password')
    .isString()
    .withMessage('סיסמה חובה')
    .isLength({ min: 8 })
    .withMessage('הסיסמה חייבת להכיל לפחות 8 תווים'),
  validateRequest,
];

const loginValidation = [
  body('email')
    .isString()
    .withMessage('כתובת דוא"ל חובה')
    .trim()
    .isEmail()
    .withMessage('כתובת דוא"ל אינה תקינה'),
  body('password')
    .isString()
    .notEmpty()
    .withMessage('יש להזין סיסמה'),
  validateRequest,
];

const forgotPasswordValidation = [
  body('email')
    .isString()
    .withMessage('כתובת דוא"ל חובה')
    .trim()
    .isEmail()
    .withMessage('כתובת דוא"ל אינה תקינה'),
  validateRequest,
];

const resetPasswordValidation = [
  body('token')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('טוקן איפוס חסר'),
  body('newPassword')
    .isString()
    .withMessage('סיסמה חדשה חובה')
    .isLength({ min: 8 })
    .withMessage('הסיסמה החדשה חייבת להכיל לפחות 8 תווים'),
  validateRequest,
];

router.post('/register', registerValidation, authController.register);
router.post('/login', loginValidation, authController.login);
router.post('/forgot-password', forgotPasswordValidation, authController.forgotPassword);
router.post('/reset-password', resetPasswordValidation, authController.resetPassword);

module.exports = router;