import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getApiErrorMessage } from '../../src/utils/api-error.utils.js';
import { localizeMessage } from '../../src/i18n/messages.js';
import en from '../../src/i18n/locales/en.json' with { type: 'json' };
import he from '../../src/i18n/locales/he.json' with { type: 'json' };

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

describe('Unstructured HTTP error localization', () => {
    const translate = (locale) => (key, options = {}) =>
        locale.messages[key.replace(/^messages\./, '')] ?? options.defaultValue;
    const cases = [
        [400, 'Please check your input and try again.', 'יש לבדוק את הפרטים שהוזנו ולנסות שוב.'],
        [403, 'You do not have permission to perform this action.', 'אין לך הרשאה לבצע פעולה זו.'],
        [429, 'Something went wrong. Please try again.', 'משהו השתבש. יש לנסות שוב.'],
        ...[500, 502, 503, 504, 599].map(status => [
            status,
            'Something went wrong on the server. Please try again.',
            'אירעה שגיאה בשרת. יש לנסות שוב.'
        ])
    ];
    for (const [status, english, hebrew] of cases) {
        it(`localizes an unstructured HTTP ${status} response in both languages`, () => {
            const error = {
                ...createError('REQUEST_ERROR', `Request failed with status code ${status}`, status),
                isRawHttpError: true
            };
            const diagnostic = structuredClone(error);
            const message = getApiErrorMessage(error);
            assert.equal(localizeMessage(message, translate(en)), english);
            assert.equal(localizeMessage(message, translate(he)), hebrew);
            assert.deepEqual(error, diagnostic);
        });
    }

    it('retains the actual backend message for a structured 400 REQUEST_ERROR', () => {
        const message = 'הבקשה אינה תקינה';
        assert.equal(getApiErrorMessage(createError('REQUEST_ERROR', message, 400)), message);
    });

    it('retains a specific operational server message for other error codes', () => {
        const message = 'שמירת המסמכים נכשלה';
        assert.equal(getApiErrorMessage(createError('STORAGE_ERROR', message, 503)), message);
    });

    it('localizes legacy unstructured 502 errors without the new flag', () => {
        const message = getApiErrorMessage(createError('REQUEST_ERROR', 'Bad Gateway', 502));
        assert.equal(localizeMessage(message, translate(he)), 'אירעה שגיאה בשרת. יש לנסות שוב.');
    });
});
