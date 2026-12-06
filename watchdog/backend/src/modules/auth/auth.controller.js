import { asyncHandler } from '../../utils/asyncHandler.js';
import { authService } from './auth.service.js';

export const authController = {
  placeholder: asyncHandler(async (req, res) => {
    void authService;
    return res.status(200).json({
      success: true,
      data: { module: 'auth', status: 'skeleton' },
    });
  }),
};