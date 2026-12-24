const { AppError } = require('../utils/AppError');
const { requestLanguage, translateMessage, translateDetails } = require('../utils/localization');

const errorMiddleware = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  const language = requestLanguage(req);

  if (err instanceof AppError && err.isOperational) {
    return res.status(err.statusCode).json({
      success: false,
      error: {
        code: err.code,
        message: translateMessage(err.message, language),
        details: translateDetails(err.details || [], language),
      },
    });
  }

  const statusCode = err.statusCode || err.status;

  if (statusCode >= 400 && statusCode < 500) {
    return res.status(statusCode).json({
      success: false,
      error: {
        code: 'REQUEST_ERROR',
        message: translateMessage('Invalid request', language),
        details: [],
      },
    });
  }

  console.error('Unexpected server error:', err);

  return res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: translateMessage('An unexpected server error occurred', language),
      details: [],
    },
  });
};

module.exports = { errorMiddleware };
