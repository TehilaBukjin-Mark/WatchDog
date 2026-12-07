const { asyncHandler } = require('../../utils/asyncHandler');
const { userService } = require('./user.service');

const userController = {
  getMeSkeleton: asyncHandler(async (req, res) => {
    void userService;
    return res.status(200).json({
      success: true,
      data: { module: 'users', status: 'skeleton', user: req.user },
      meta: {},
    });
  }),
};

module.exports = { userController };
