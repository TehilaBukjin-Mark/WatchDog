const express = require('express');
const { param, validationResult } = require('express-validator');
const { AppError } = require('../../utils/AppError');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const notificationController = require('./notification.controller');

const router = express.Router();

const validateRequest = (req, res, next) => {
    const errors = validationResult(req);

    if (!errors.isEmpty()) {
        const details = errors.array().map((err) => ({
            field: err.path,
            message: err.msg
        }));

        return next(new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid input data',
            details
        ));
    }

    return next();
};

const notificationIdValidation = [
    param('id')
        .isMongoId()
        .withMessage('Invalid notification ID'),
    validateRequest
];

router.get(
    '/',
    authMiddleware,
    notificationController.listNotifications
);

router.delete(
    '/:id',
    authMiddleware,
    notificationIdValidation,
    notificationController.deleteNotification
);

router.delete(
    '/',
    authMiddleware,
    notificationController.deleteAllNotifications
);

module.exports = router;
