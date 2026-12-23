const { requestLanguage, translateMessage } = require('../../utils/localization');
const { asyncHandler } = require('../../utils/asyncHandler');
const { authService } = require('./auth.service');

const authController = {
  register: asyncHandler(async (req, res) => {
    const { name, email, password, preferredLanguage } = req.body;
    const result = await authService.register({ name, email, password, preferredLanguage });

    return res.status(201).json({
      success: true,
      message: translateMessage('Registration completed successfully', requestLanguage(req)),
      data: result,
      meta: {},
    });
  }),

  login: asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const result = await authService.login({ email, password });

    return res.status(200).json({
      success: true,
      message: translateMessage('Login successful', requestLanguage(req)),
      data: result,
      meta: {},
    });
  }),

  forgotPassword: asyncHandler(async (req, res) => {
    const { email } = req.body;
    const result = await authService.forgotPassword({ email });

    return res.status(200).json({
      success: true,
      message: translateMessage(result.message, requestLanguage(req)),
      data: {},
      meta: {},
    });
  }),

  resetPassword: asyncHandler(async (req, res) => {
    const { token, newPassword } = req.body;
    const result = await authService.resetPassword({ token, newPassword });

    return res.status(200).json({
      success: true,
      message: translateMessage(result.message, requestLanguage(req)),
      data: {},
      meta: {},
    });
  }),
};

module.exports = { authController };
