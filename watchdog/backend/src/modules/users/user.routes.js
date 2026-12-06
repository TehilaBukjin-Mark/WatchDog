const express = require('express');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const { userController } = require('./user.controller');

const router = express.Router();

router.get('/me', authMiddleware, userController.getMeSkeleton);

module.exports = router;