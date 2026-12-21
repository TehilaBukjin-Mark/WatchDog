const { asyncHandler } = require('../../utils/asyncHandler');
const sharedSubscriptionService = require('./shared-subscription.service');

const getUserId = (req) => req.user.id || req.user._id;

const addParticipants = asyncHandler(async (req, res) => {
  const data = await sharedSubscriptionService.addParticipants(
    req.params.id,
    getUserId(req),
    req.body.emails
  );

  return res.status(201).json({
    success: true,
    message: 'Invitations sent successfully',
    data,
  });
});

const respondToInvitation = asyncHandler(async (req, res) => {
  const { action } = req.body;
  const subscription = await sharedSubscriptionService.respondToInvitation(
    req.params.id,
    getUserId(req),
    action
  );

  const responsePayload = {
    success: true,
    data: subscription,
  };

  if (action === 'decline') {
    responsePayload.message = 'Invitation declined. You have been removed from the subscription.';
  }

  return res.status(200).json(responsePayload);
});

const updatePaymentStatus = asyncHandler(async (req, res) => {
  const data = await sharedSubscriptionService.updatePaymentStatus(
    req.params.id,
    getUserId(req),
    req.body.paymentStatus
  );

  return res.status(200).json({
    success: true,
    data,
  });
});

const removeParticipant = asyncHandler(async (req, res) => {
  const subscription = await sharedSubscriptionService.removeParticipant(
    req.params.id,
    getUserId(req),
    req.params.identifier
  );

  return res.status(200).json({
    success: true,
    data: subscription,
  });
});

module.exports = {
  addParticipants,
  respondToInvitation,
  updatePaymentStatus,
  removeParticipant,
};