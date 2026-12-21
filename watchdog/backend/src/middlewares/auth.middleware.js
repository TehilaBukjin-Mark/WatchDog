const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AppError } = require('../utils/AppError');

const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication token is required'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Authentication token is missing'));
  }

  const secret = env.jwtSecret || env.JWT_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    return next(new AppError(500, 'INTERNAL_SERVER_ERROR', 'Authentication is not configured on the server'));
  }

  try {
    const decoded = jwt.verify(token, secret);
    const userId = decoded.userId || decoded._id || decoded.id;

    if (!userId) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token'));
    }

    req.user = { _id: userId, id: userId };
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError(401, 'TOKEN_EXPIRED', 'Authentication token has expired'));
    }
    return next(new AppError(401, 'UNAUTHORIZED', 'Invalid authentication token'));
  }
};

module.exports = { authMiddleware };