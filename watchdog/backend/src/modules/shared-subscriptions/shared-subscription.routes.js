const express = require('express');
const { body, param, validationResult } = require('express-validator');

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
      new AppError(400, 'VALIDATION_ERROR', 'Invalid input data', details)
    );
  }
  return next();
};

const subscriptionIdValidation = [
  param('id').isMongoId().withMessage('Invalid subscription ID'),
];

const addParticipantsValidation = [
  ...subscriptionIdValidation,
  body('emails')
    .isArray({ min: 1 })
    .withMessage('Provide a list with at least one email address'),
  body('emails.*')
    .isString()
    .trim()
    .isEmail()
    .withMessage('Invalid participant email address'),
];

const respondToInvitationValidation = [
  ...subscriptionIdValidation,
  body('action')
    .isIn(['accept', 'decline'])
    .withMessage('Action must be accept or decline'),
];

const updatePaymentStatusValidation = [
  ...subscriptionIdValidation,
  body('paymentStatus')
    .isIn(['Paid', 'Unpaid'])
    .withMessage('Payment status must be Paid or Unpaid'),
];

const removeParticipantValidation = [
  ...subscriptionIdValidation,
  param('identifier')
    .isString()
    .trim()
    .notEmpty()
    .withMessage('Participant identifier (userId or email) is required'),
];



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
