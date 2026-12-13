const { AppError } = require('../utils/AppError');

const errorMiddleware = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof AppError && err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: err.message,
        details: err.details || [],
      },
    });
  }

  const statusCode = err.statusCode || err.status;

  if (statusCode >= 400 && statusCode < 500) {
    return res.status(statusCode).json({
      success: false,
      error: {
        code: 'REQUEST_ERROR',
        message: 'Invalid request',
        details: [],
      },
    });
  }

  console.error('Unexpected server error:', err);

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected server error occurred',
      details: [],
    },
  });
};

module.exports = { errorMiddleware };