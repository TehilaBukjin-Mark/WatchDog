const express = require('express');
const { body, validationResult } = require('express-validator');
const { AppError } = require('../../utils/AppError');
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
    return next(new AppError(400, 'VALIDATION_ERROR', 'נתוני הקלט אינם תקינים', details));
  }
  return next();
};

const updateMeValidation = [
  body('name')
    .optional()
    .isString()
    .withMessage('שם מלא חייב להיות מחרוזת')
    .trim()
    .isLength({ min: 2, max: 100 })
    .withMessage('שם מלא חייב להכיל בין 2 ל-100 תווים'),
  body('emailNotificationsEnabled')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('העדפת התראות במייל חייבת להיות ערך בוליאני'),
  body().custom((value, { req }) => {
    if (req.body.name === undefined && req.body.emailNotificationsEnabled === undefined) {
      throw new Error('יש לשלוח לפחות שדה אחד לעדכון (name או emailNotificationsEnabled)');
    }
    return true;
  }),
  validateRequest,
];

const changePasswordValidation = [
  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('יש להזין סיסמה נוכחית'),
  body('newPassword')
    .isString()
    .withMessage('סיסמה חדשה חובה')
    .isLength({ min: 8 })
    .withMessage('הסיסמה החדשה חייבת להכיל לפחות 8 תווים')
    .custom((value, { req }) => {
      if (value === req.body.currentPassword) {
        throw new Error('הסיסמה החדשה חייבת להיות שונה מהסיסמה הנוכחית');
      }
      return true;
    }),
  validateRequest,
];

const requestEmailChangeValidation = [
  body('newEmail')
    .isString()
    .withMessage('כתובת דוא"ל חדשה חובה')
    .trim()
    .isEmail()
    .withMessage('כתובת דוא"ל חדשה אינה תקינה'),
  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('יש להזין סיסמה נוכחית'),
  validateRequest,
];

const verifyEmailChangeValidation = [
  body('token')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('טוקן אימות חסר'),
  validateRequest,
];

router.get('/me', authMiddleware, userController.getMe);
router.patch('/me', authMiddleware, updateMeValidation, userController.updateMe);
router.patch('/me/password', authMiddleware, changePasswordValidation, userController.changePassword);
router.post('/me/email-change', authMiddleware, requestEmailChangeValidation, userController.requestEmailChange);
router.post('/verify-email-change', verifyEmailChangeValidation, userController.verifyEmailChange);

module.exports = router;