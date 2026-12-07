const express = require('express');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const { subscriptionController } = require('./subscription.controller');

const router = express.Router();

router.get('/', authMiddleware, subscriptionController.placeholder);

module.exports = router;