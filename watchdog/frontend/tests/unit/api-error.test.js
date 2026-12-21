import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getApiErrorMessage } from '../../src/utils/api-error.utils.js';
import {
    getApiErrorMessage as legacyGetApiErrorMessage
} from '../../src/utils/auth.utils.js';

function createError(code, message, status, details = []) {
    return {
        success: false,
        status,
        error: { code, message, details }
    };
}

describe('API error message utility', () => {
    it('preserves compatibility with existing auth imports', () => {
        assert.equal(legacyGetApiErrorMessage, getApiErrorMessage);
    });

    it('returns a custom fallback for missing errors', () => {
        assert.equal(
            getApiErrorMessage(null, 'Operation failed.'),
            'Operation failed.'
        );
    });

    it('prioritizes English validation details', () => {
        const error = createError(
            'VALIDATION_ERROR',
            'Invalid input data',
            400,
            [{ field: 'email', message: 'Invalid email address' }]
        );

        assert.equal(
            getApiErrorMessage(error),
            'Invalid email address'
        );
    });

    it('skips validation details containing Hebrew text', () => {
        const error = createError(
            'VALIDATION_ERROR',
            'Invalid input data',
            400,
            [
                { message: '\u05E9\u05D2\u05D9\u05D0\u05D4' },
                { message: 'Invalid email address' }
            ]
        );

        assert.equal(
            getApiErrorMessage(error),
            'Invalid email address'
        );
    });

    it('preserves context-specific credential errors', () => {
        const error = createError(
            'INVALID_CREDENTIALS',
            'The current password is incorrect',
            401
        );

        assert.equal(
            getApiErrorMessage(error),
            'The current password is incorrect'
        );
    });

    it('maps Hebrew server messages to English', () => {
        const error = createError(
            'NOT_SUBSCRIPTION_OWNER',
            '\u05E9\u05D2\u05D9\u05D0\u05D4',
            403
        );

        assert.equal(
            getApiErrorMessage(error),
            'Only the subscription owner can perform this action.'
        );
    });

    it('preserves context-specific message overrides', () => {
        const error = createError(
            'PARTICIPANT_ALREADY_EXISTS',
            'Duplicate participant',
            409
        );

        assert.equal(
            getApiErrorMessage(error, 'Action failed.', {
                PARTICIPANT_ALREADY_EXISTS:
                    'This participant has already been added.'
            }),
            'This participant has already been added.'
        );
    });

    const transportCases = [
        [
            'NETWORK_ERROR',
            'Unable to connect to the server. Please try again.'
        ],
        [
            'REQUEST_TIMEOUT',
            'Request timed out. Please try again.'
        ],
        [
            'TOKEN_EXPIRED',
            'Your session has expired. Please log in again.'
        ],
        [
            'UNAUTHORIZED',
            'Please log in again to continue.'
        ],
        [
            'INTERNAL_SERVER_ERROR',
            'Something went wrong on the server. Please try again.'
        ]
    ];

    for (const [code, expected] of transportCases) {
        it(`provides a friendly message for ${code}`, () => {
            assert.equal(
                getApiErrorMessage(createError(code, 'Raw error', null)),
                expected
            );
        });
    }

    const statusCases = [
        [400, 'Please check your input and try again.'],
        [401, 'Authentication failed.'],
        [403, 'You do not have permission to perform this action.'],
        [404, 'The requested resource was not found.'],
        [409, 'The resource has changed. Please refresh and try again.'],
        [422, 'The requested action could not be completed.'],
        [500, 'Something went wrong on the server. Please try again.']
    ];

    for (const [status, expected] of statusCases) {
        it(`handles HTTP ${status} without a known error code`, () => {
            assert.equal(
                getApiErrorMessage({ status }),
                expected
            );
        });
    }

    it('preserves the original error envelope', () => {
        const error = createError(
            'CONFLICT',
            'Product changed during document upload',
            409
        );

        const original = structuredClone(error);

        getApiErrorMessage(error);

        assert.deepEqual(error, original);
    });

    it('handles unknown error codes safely', () => {
        assert.equal(
            getApiErrorMessage(
                { error: { code: 'constructor' } },
                'Action failed.'
            ),
            'Action failed.'
        );
    });

    it('handles malformed error details safely', () => {
        assert.equal(
            getApiErrorMessage({
                error: {
                    details: [null, {}, { message: 123 }],
                    message: 'Operation failed'
                }
            }),
            'Operation failed'
        );
    });
});

describe('Invitation error messages', () => {
    it('provides a specific message for self-invitation', () => {
        const error = createError(
            'SELF_INVITATION_NOT_ALLOWED',
            undefined,
            400
        );

        assert.equal(
            getApiErrorMessage(error),
            'You cannot invite yourself.'
        );
    });
});
