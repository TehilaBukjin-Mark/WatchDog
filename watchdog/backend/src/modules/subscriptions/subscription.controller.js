const { asyncHandler } = require('../../utils/asyncHandler');
const { subscriptionService } = require('./subscription.service');

const subscriptionController = {
  placeholder: asyncHandler(async (req, res) => {
    void subscriptionService;
    return res.status(200).json({
      success: true,
      data: { module: 'subscriptions', status: 'skeleton' },
    });
  }),
};

module.exports = { subscriptionController };
