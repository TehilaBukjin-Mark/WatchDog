const { asyncHandler } = require('../../utils/asyncHandler');
const { authService } = require('./auth.service');

const authController = {
  placeholder: asyncHandler(async (req, res) => {
    void authService;
    return res.status(200).json({
      success: true,
      data: { module: 'auth', status: 'skeleton' },
    });
  }),
};

module.exports = { authController };
