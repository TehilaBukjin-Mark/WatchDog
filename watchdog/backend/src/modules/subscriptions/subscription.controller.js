import { asyncHandler } from '../../utils/asyncHandler.js';
import { subscriptionService } from './subscription.service.js';

export const subscriptionController = {
  placeholder: asyncHandler(async (req, res) => {
    void subscriptionService;
    return res.status(200).json({
      success: true,
      data: { module: 'subscriptions', status: 'skeleton' },
    });
  }),
};