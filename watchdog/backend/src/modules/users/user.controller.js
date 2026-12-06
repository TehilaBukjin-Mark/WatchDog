const { userService } = require('./user.service');

const userController = {
  getMeSkeleton: (req, res, next) => {
    try {
      void userService;
      return res.status(200).json({
        success: true,
        data: { module: 'users', status: 'skeleton', user: req.user },
        meta: {},
      });
    } catch (err) {
      return next(err);
    }
  },
};

module.exports = { userController };