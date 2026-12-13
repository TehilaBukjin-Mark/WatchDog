const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const env = require('../../../src/config/env');
const { AppError } = require('../../../src/utils/AppError');
const { errorMiddleware } = require('../../../src/middlewares/error.middleware');
const { asyncHandler } = require('../../../src/utils/asyncHandler');
const { authMiddleware } = require('../../../src/middlewares/auth.middleware');

const createMockRes = () => {
  const res = {
    statusCode: 200,
    body: null,
    headersSent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

describe('Backend Core: AppError, errorMiddleware, asyncHandler & authMiddleware (Issue 1.3)', () => {
  describe('AppError & errorMiddleware', () => {
    it('constructs operational AppError with statusCode, code, message and details', () => {
      const err = new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid input',
        [{ field: 'email' }]
      );

      assert.ok(err instanceof Error);
      assert.equal(err.statusCode, 400);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.equal(err.message, 'Invalid input');
      assert.deepEqual(err.details, [{ field: 'email' }]);
      assert.equal(err.isOperational, true);
    });

    it('formats AppError into standard error envelope without leaking stack', () => {
      const err = new AppError(
        403,
        'NOT_SUBSCRIPTION_OWNER',
        'Access denied'
      );

      const res = createMockRes();

      errorMiddleware(err, {}, res, () => {});

      assert.equal(res.statusCode, 403);
      assert.deepEqual(res.body, {
        success: false,
        error: {
          code: 'NOT_SUBSCRIPTION_OWNER',
          message: 'Access denied',
          details: [],
        },
      });

      assert.equal(res.body.stack, undefined);
      assert.equal(res.body.error.stack, undefined);
    });

    it('maps unexpected errors to 500 INTERNAL_SERVER_ERROR without exposing stack', () => {
      const unexpected = new Error('Database socket crashed');
      const res = createMockRes();

      errorMiddleware(unexpected, {}, res, () => {});

      assert.equal(res.statusCode, 500);
      assert.equal(res.body.success, false);
      assert.equal(res.body.error.code, 'INTERNAL_SERVER_ERROR');
      assert.equal(res.body.stack, undefined);
    });

    it('hides internal error messages, codes and details', () => {
      const err = new Error('Sensitive database information');
      err.code = 11000;
      err.details = ['Internal database details'];

      const res = createMockRes();

      errorMiddleware(err, {}, res, () => {});

      assert.equal(res.statusCode, 500);
      assert.deepEqual(res.body, {
        success: false,
        error: {
          code: 'INTERNAL_SERVER_ERROR',
          message: 'An unexpected server error occurred',
          details: [],
        },
      });
    });

    it('preserves operational error details', () => {
      const details = [
        { field: 'name', message: 'Name is required' },
      ];

      const err = new AppError(
        400,
        'VALIDATION_ERROR',
        'Invalid input data',
        details
      );

      const res = createMockRes();

      errorMiddleware(err, {}, res, () => {});

      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid input data',
          details,
        },
      });
    });

    it('preserves client error status without exposing internal details', () => {
      const err = new SyntaxError('Sensitive request content');
      err.status = 400;

      const res = createMockRes();

      errorMiddleware(err, {}, res, () => {});

      assert.equal(res.statusCode, 400);
      assert.deepEqual(res.body, {
        success: false,
        error: {
          code: 'REQUEST_ERROR',
          message: 'Invalid request',
          details: [],
        },
      });
    });

    it('forwards errors to next when response headers have already been sent', () => {
      const err = new Error('Response already started');
      const res = createMockRes();
      res.headersSent = true;

      let forwardedErr = null;

      errorMiddleware(err, {}, res, (error) => {
        forwardedErr = error;
      });

      assert.equal(forwardedErr, err);
      assert.equal(res.body, null);
      assert.equal(res.statusCode, 200);
    });
  });

  describe('asyncHandler', () => {
    it('forwards rejected async errors to next()', async () => {
      const boom = new AppError(
        422,
        'BUSINESS_RULE_VIOLATION',
        'Business rule violation'
      );

      const wrapped = asyncHandler(async () => {
        throw boom;
      });

      let forwardedErr = null;

      await wrapped({}, {}, (err) => {
        forwardedErr = err;
      });

      assert.equal(forwardedErr, boom);
    });
  });

  describe('authMiddleware', () => {
    it('passes 401 UNAUTHORIZED when Authorization header is missing or malformed', () => {
      let capturedErr = null;

      authMiddleware({ headers: {} }, {}, (err) => {
        capturedErr = err;
      });

      assert.equal(capturedErr.statusCode, 401);
      assert.equal(capturedErr.code, 'UNAUTHORIZED');

      let badSchemeErr = null;

      authMiddleware(
        { headers: { authorization: 'Basic abc123' } },
        {},
        (err) => {
          badSchemeErr = err;
        }
      );

      assert.equal(badSchemeErr.statusCode, 401);
      assert.equal(badSchemeErr.code, 'UNAUTHORIZED');
    });

    it('passes 401 UNAUTHORIZED when token signature is invalid', () => {
      const badToken = jwt.sign(
        { userId: '674f1a2b3c4d5e6f7a8b9c01' },
        'wrong-secret'
      );

      let capturedErr = null;

      authMiddleware(
        { headers: { authorization: `Bearer ${badToken}` } },
        {},
        (err) => {
          capturedErr = err;
        }
      );

      assert.equal(capturedErr.statusCode, 401);
      assert.equal(capturedErr.code, 'UNAUTHORIZED');
    });

    it('passes 401 TOKEN_EXPIRED when JWT is expired', () => {
      const expiredToken = jwt.sign(
        { userId: '674f1a2b3c4d5e6f7a8b9c01' },
        env.jwtSecret,
        { expiresIn: -10 }
      );

      let capturedErr = null;

      authMiddleware(
        { headers: { authorization: `Bearer ${expiredToken}` } },
        {},
        (err) => {
          capturedErr = err;
        }
      );

      assert.equal(capturedErr.statusCode, 401);
      assert.equal(capturedErr.code, 'TOKEN_EXPIRED');
    });

    it('attaches req.user = { _id, id } and calls next() for a valid JWT', () => {
      const userId = '674f1a2b3c4d5e6f7a8b9c01';

      const validToken = jwt.sign(
        { userId },
        env.jwtSecret,
        { expiresIn: '1h' }
      );

      const req = {
        headers: {
          authorization: `Bearer ${validToken}`,
        },
      };

      let nextArg = 'NOT_CALLED';

      authMiddleware(req, {}, (err) => {
        nextArg = err;
      });

      assert.equal(nextArg, undefined);
      assert.deepEqual(req.user, { _id: userId, id: userId });
    });
  });
});