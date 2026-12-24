import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getApiErrorMessage } from '../../src/utils/api-error.utils.js';

function createError(code, message, status, details = []) {
    return {
        success: false,
        status,
        error: { code, message, details }
    };
}

describe('API error localization regression', () => {

    const cases = [
        [
            'Hebrew validation details',
            createError(
                'VALIDATION_ERROR',
                'Invalid input',
                400,
                [{ field: 'email', message: 'כתובת האימייל אינה תקינה' }]
            ),
            'כתובת האימייל אינה תקינה'
        ],
        [
            'Hebrew validation message',
            createError(
                'VALIDATION_ERROR',
                'יש להזין מחיר חיובי',
                400
            ),
            'יש להזין מחיר חיובי'
        ],
        [
            'Hebrew login error',
            createError(
                'INVALID_CREDENTIALS',
                'כתובת האימייל או הסיסמה שגויות',
                401
            ),
            'כתובת האימייל או הסיסמה שגויות'
        ],
        [
            'Hebrew business rule error',
            createError(
                'BUSINESS_RULE_VIOLATION',
                'לא ניתן להזמין משתתפים למנוי שבוטל',
                422
            ),
            'לא ניתן להזמין משתתפים למנוי שבוטל'
        ],
        [
            'Hebrew permission error',
            createError(
                'NOT_SUBSCRIPTION_OWNER',
                'רק בעל המנוי רשאי לבצע פעולה זו',
                403
            ),
            'רק בעל המנוי רשאי לבצע פעולה זו'
        ],
        [
            'English validation details',
            createError(
                'VALIDATION_ERROR',
                'Invalid input',
                400,
                [{ field: 'email', message: 'Invalid email address' }]
            ),
            'Invalid email address'
        ],
        [
            'English credential error',
            createError(
                'INVALID_CREDENTIALS',
                'The current password is incorrect',
                401
            ),
            'The current password is incorrect'
        ],
        [
            'English message with Hebrew subscription name',
            createError(
                'BUSINESS_RULE_VIOLATION',
                'Subscription "מנוי משפחתי" is cancelled',
                422
            ),
            'Subscription "מנוי משפחתי" is cancelled'
        ],
        [
            'Hebrew message with English product name',
            createError(
                'RESOURCE_NOT_FOUND',
                'המוצר iPhone 17 לא נמצא',
                404
            ),
            'המוצר iPhone 17 לא נמצא'
        ],
        [
            'Hebrew product name inside English message',
            createError(
                'RESOURCE_NOT_FOUND',
                'Product "מכונת כביסה" was not found',
                404
            ),
            'Product "מכונת כביסה" was not found'
        ],
        [
            'Malformed details followed by valid Hebrew detail',
            createError(
                'VALIDATION_ERROR',
                'Invalid input',
                400,
                [
                    null,
                    {},
                    { message: 123 },
                    { message: '   ' },
                    { message: 'שם המוצר הוא שדה חובה' }
                ]
            ),
            'שם המוצר הוא שדה חובה'
        ],
        [
            'Unknown error code with specific Hebrew message',
            createError(
                'UNKNOWN_CUSTOM_ERROR',
                'לא ניתן להשלים את הפעולה',
                422
            ),
            'לא ניתן להשלים את הפעולה'
        ]
    ];

    for (const [name, error, expected] of cases) {
        it(name, () => {
            assert.equal(getApiErrorMessage(error), expected);
        });
    }
});
