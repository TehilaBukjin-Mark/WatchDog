const express = require('express');
const { body, param, validationResult } = require('express-validator');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const { AppError } = require('../../utils/AppError');
const sharedSubscriptionController = require('./shared-subscription.controller');

const router = express.Router({ mergeParams: true });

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

const addParticipantsValidation = [
  ...subscriptionIdValidation,
  body('emails')
    .isArray({ min: 1 })
    .withMessage('יש לספק רשימה של כתובת דוא"ל אחת לפחות'),
  body('emails.*')
    .isString()
    .trim()
    .isEmail()
    .withMessage('כתובת דוא"ל של משתתף אינה תקינה'),
];

const respondToInvitationValidation = [
  ...subscriptionIdValidation,
  body('action')
    .isIn(['accept', 'decline'])
    .withMessage('הפעולה חייבת להיות accept או decline'),
];

const updatePaymentStatusValidation = [
  ...subscriptionIdValidation,
  body('paymentStatus')
    .isIn(['Paid', 'Unpaid'])
    .withMessage('סטטוס התשלום חייב להיות Paid או Unpaid'),
];

const removeParticipantValidation = [
  ...subscriptionIdValidation,
  param('identifier')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('מזהה משתתף (userId או email) נדרש'),
];

router.use(authMiddleware);

router.post(
  '/:id/participants',
  addParticipantsValidation,
  handleValidationErrors,
  sharedSubscriptionController.addParticipants
);

router.patch(
  '/:id/participants/invitation',
  respondToInvitationValidation,
  handleValidationErrors,
  sharedSubscriptionController.respondToInvitation
);

router.patch(
  '/:id/participants/payment',
  updatePaymentStatusValidation,
  handleValidationErrors,
  sharedSubscriptionController.updatePaymentStatus
);

router.delete(
  '/:id/participants/:identifier',
  removeParticipantValidation,
  handleValidationErrors,
  sharedSubscriptionController.removeParticipant
);

module.exports = router;