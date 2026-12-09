const express = require('express');
const { authController } = require('./auth.controller');

const router = express.Router();

router.get('/', authController.placeholder);

module.exports = router;