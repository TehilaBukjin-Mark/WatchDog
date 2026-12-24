const { asyncHandler } = require('../../utils/asyncHandler');
const { authService } = require('./auth.service');

const authController = {
  register: asyncHandler(async (req, res) => {
    const { name, email, password } = req.body;
    const result = await authService.register({ name, email, password });

    return res.status(201).json({
      success: true,
      message: 'Registration completed successfully',
      data: result,
      meta: {},
    });
  }),

  login: asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const result = await authService.login({ email, password });

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      data: result,
      meta: {},
    });
  }),

  googleLogin: asyncHandler(async (req, res) => {
    const { credential } = req.body;
    const result = await authService.googleLogin({ credential });

    return res.status(200).json({
      success: true,
      message: 'Google authentication successful',
      data: result,
      meta: {},
    });
  }),

  forgotPassword: asyncHandler(async (req, res) => {
    const { email } = req.body;
    const result = await authService.forgotPassword({ email });

    return res.status(200).json({
      success: true,
      message: result.message,
      data: {},
      meta: {},
    });
  }),

  resetPassword: asyncHandler(async (req, res) => {
    const { token, newPassword } = req.body;
    const result = await authService.resetPassword({ token, newPassword });

    return res.status(200).json({
      success: true,
      message: result.message,
      data: {},
      meta: {},
    });
  }),
};

module.exports = { authController };