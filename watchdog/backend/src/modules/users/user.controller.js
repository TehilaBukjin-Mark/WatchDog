const { requestLanguage, translateMessage } = require('../../utils/localization');
const { asyncHandler } = require('../../utils/asyncHandler');
const { userService } = require('./user.service');

const userController = {
  getMe: asyncHandler(async (req, res) => {
    const user = await userService.getMe(req.user._id);

    return res.status(200).json({
      success: true,
      data: user,
      meta: {},
    });
  }),

  updateMe: asyncHandler(async (req, res) => {
    const { name, emailNotificationsEnabled, preferredLanguage, preferredCurrency, avatarId } = req.body;
    const updatedUser = await userService.updateMe(req.user._id, {
      name,
      emailNotificationsEnabled,
      preferredLanguage,
      preferredCurrency,
      avatarId,
    });

    return res.status(200).json({
      success: true,
      message: translateMessage('Profile updated successfully', requestLanguage(req)),
      data: updatedUser,
      meta: {},
    });
  }),

  changePassword: asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const result = await userService.changePassword(req.user._id, {
      currentPassword,
      newPassword,
    });

    return res.status(200).json({
      success: true,
      message: translateMessage(result.message, requestLanguage(req)),
      data: {},
      meta: {},
    });
  }),

  requestEmailChange: asyncHandler(async (req, res) => {
    const { newEmail, currentPassword } = req.body;
    const result = await userService.requestEmailChange(req.user._id, {
      newEmail,
      currentPassword,
    });

    return res.status(200).json({
      success: true,
      message: translateMessage('Verification email sent to the new address', requestLanguage(req)),
      data: result,
      meta: {},
    });
  }),

  verifyEmailChange: asyncHandler(async (req, res) => {
    const { token } = req.body;
    const result = await userService.verifyEmailChange({ token });

    return res.status(200).json({
      success: true,
      message: translateMessage('Email verified and updated successfully', requestLanguage(req)),
      data: result,
      meta: {},
    });
  }),
};

module.exports = { userController };
