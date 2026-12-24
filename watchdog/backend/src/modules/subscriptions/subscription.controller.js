const { requestLanguage, translateMessage } = require('../../utils/localization');
const { asyncHandler } = require('../../utils/asyncHandler');
const { subscriptionService } = require('./subscription.service');

const getUserId = (req) => req.user.id || req.user._id;

const subscriptionController = {
  listSubscriptions: asyncHandler(async (req, res) => {
    const { subscriptions, summary } = await subscriptionService.listSubscriptions(
      getUserId(req),
      req.query
    );

    return res.status(200).json({
      success: true,
      data: { subscriptions },
      meta: { summary },
    });
  }),

  getSubscriptionById: asyncHandler(async (req, res) => {
    const subscription = await subscriptionService.getSubscriptionById(
      req.params.id,
      getUserId(req)
    );

    return res.status(200).json({
      success: true,
      data: subscription,
    });
  }),

  createSubscription: asyncHandler(async (req, res) => {
    const subscription = await subscriptionService.createSubscription(
      getUserId(req),
      req.body
    );

    return res.status(201).json({
      success: true,
      data: subscription,
    });
  }),

  updateSubscription: asyncHandler(async (req, res) => {
    const subscription = await subscriptionService.updateSubscription(
      req.params.id,
      getUserId(req),
      req.body
    );

    return res.status(200).json({
      success: true,
      data: subscription,
    });
  }),

  cancelSubscription: asyncHandler(async (req, res) => {
    const subscription = await subscriptionService.cancelSubscription(
      req.params.id,
      getUserId(req)
    );

    return res.status(200).json({
      success: true,
      data: subscription,
    });
  }),

  deleteSubscription: asyncHandler(async (req, res) => {
    await subscriptionService.deleteSubscription(
      req.params.id,
      getUserId(req)
    );

    return res.status(200).json({
      success: true,
      message: translateMessage('Subscription deleted successfully', requestLanguage(req)),
    });
  }),
};

module.exports = { subscriptionController };
