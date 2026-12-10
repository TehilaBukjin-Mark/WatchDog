
const express = require('express');
const notificationController = require('./notification.controller');

const router = express.Router();

// Notifications routes skeleton.
// Full implementation will be added in Issue 3.4.

router.get('/', notificationController.listNotifications);

router.delete('/:id', notificationController.deleteNotification);

router.delete('/', notificationController.deleteAllNotifications);

module.exports = router;
