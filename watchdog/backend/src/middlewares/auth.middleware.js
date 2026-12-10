const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { AppError } = require('../utils/AppError');

const authMiddleware = (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'נדרש טוקן אימות'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'טוקן אימות חסר'));
  }

  const secret = env.jwtSecret || env.JWT_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    return next(new AppError(500, 'INTERNAL_SERVER_ERROR', 'חסרה הגדרת מפתח אימות בשרת'));
  }

  try {
    const decoded = jwt.verify(token, secret);
    const userId = decoded.userId || decoded._id || decoded.id;

    if (!userId) {
      return next(new AppError(401, 'UNAUTHORIZED', 'טוקן אימות לא תקין'));
    }

    req.user = { _id: userId, id: userId };
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError(401, 'TOKEN_EXPIRED', 'תוקף טוקן האימות פג'));
    }
    return next(new AppError(401, 'UNAUTHORIZED', 'טוקן אימות לא תקין'));
  }
};

module.exports = { authMiddleware };