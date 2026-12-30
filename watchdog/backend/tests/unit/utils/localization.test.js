const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeLanguage, isSupportedLanguage, requestLanguage,
    translateMessage, translateDetails, accountEmail,
} = require('../../../src/utils/localization');
const { localizeNotification } = require('../../../src/utils/notification-localization');
const { AppError } = require('../../../src/utils/AppError');
const { errorMiddleware } = require('../../../src/middlewares/error.middleware');

describe('Backend localization (Issue 6.2)', () => {
    it('selects supported languages, respects quality weights, and falls back to English', () => {
        const select = (value) => requestLanguage({ headers: { 'accept-language': value } });
        assert.equal(select(undefined), 'en');
        assert.equal(select('he-IL,en;q=0.8'), 'he');
        assert.equal(select('he;q=0.2,en-US;q=0.9'), 'en');
        assert.equal(select('fr,he;q=0'), 'en');
        assert.equal(select('he;q=bogus'), 'en');
        assert.equal(normalizeLanguage(undefined), 'en');
        assert.equal(normalizeLanguage('he'), 'he');
        assert.equal(isSupportedLanguage(['he']), false);
        assert.equal(isSupportedLanguage(null), false);
    });

    it('localizes known messages without changing fields, dynamic values or unknown messages', () => {
        assert.equal(translateMessage('User not found', 'he'), 'המשתמש לא נמצא');
        assert.equal(translateMessage('User not found', 'en'), 'User not found');
        assert.equal(translateMessage('Unknown custom message', 'he'), 'Unknown custom message');
        assert.match(translateMessage('A product can contain up to 5 documents', 'he'), /5/);
        const details = [{ field: 'email', message: 'Invalid email address', extra: true }];
        assert.deepEqual(translateDetails(details, 'he'), [
            { field: 'email', message: 'כתובת האימייל אינה תקינה', extra: true },
        ]);
        assert.equal(details[0].message, 'Invalid email address');
    });

    it('preserves the status, code, and validation field in localized errors', () => {
        const err = new AppError(400, 'VALIDATION_ERROR', 'Invalid input data', [
            { field: 'name', message: 'Full name must be a string' },
        ]);
        const res = {
            status(statusCode) { this.statusCode = statusCode; return this; },
            json(body) { this.body = body; return this; },
        };
        errorMiddleware(err, { headers: { 'accept-language': 'he' } }, res, () => assert.fail());
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.error.code, 'VALIDATION_ERROR');
        assert.match(res.body.error.message, /[א-ת]/);
        assert.equal(res.body.error.details[0].field, 'name');
        assert.match(res.body.error.details[0].message, /[א-ת]/);
    });

    it('localizes avatar and document-name errors without changing codes or fields', () => {
        const errors = [
            ['Invalid avatar selection', 'בחירת האווטאר אינה תקינה'],
            ['Please select a valid avatar', 'יש לבחור אווטאר תקין'],
            ['Invalid file name', 'שם הקובץ אינו תקין'],
            ['The file extension cannot be changed', 'לא ניתן לשנות את סיומת הקובץ'],
        ];
        for (const [english, hebrew] of errors) {
            assert.equal(translateMessage(english, 'en'), english);
            assert.equal(translateMessage(english, 'he'), hebrew);
        }
        const err = new AppError(400, 'VALIDATION_ERROR', errors[0][0], [
            { field: 'avatarId', message: errors[1][0] },
        ]);
        const res = {
            status(statusCode) { this.statusCode = statusCode; return this; },
            json(body) { this.body = body; return this; },
        };
        errorMiddleware(err, { headers: { 'accept-language': 'he' } }, res, () => assert.fail());
        assert.equal(res.statusCode, 400);
        assert.equal(res.body.error.code, 'VALIDATION_ERROR');
        assert.deepEqual(res.body.error.details, [{ field: 'avatarId', message: errors[1][1] }]);
    });

    it('keeps the same account email link in both languages', () => {
        const url = 'http://localhost:5173/reset-password?token=test-token';
        for (const kind of ['passwordReset', 'verifyEmail']) {
            const english = accountEmail(kind, url, 'en');
            const hebrew = accountEmail(kind, url, 'he');
            assert.match(hebrew.subject, /[א-ת]/);
            assert.notEqual(english.subject, hebrew.subject);
            assert.ok(english.text.endsWith(url));
            assert.ok(hebrew.text.endsWith(url));
        }
    });

    it('localizes notification read-state responses and validation without changing English', () => {
        assert.equal(translateMessage('You cannot update this notification', 'he'), 'אין לך הרשאה לעדכן התראה זו');
        assert.equal(translateMessage('You cannot update this notification', 'en'), 'You cannot update this notification');
        assert.equal(translateMessage('isRead must be a boolean', 'he'), 'סטטוס הקריאה חייב להיות ערך בוליאני');
        assert.equal(translateMessage('isRead must be a boolean', 'en'), 'isRead must be a boolean');
        assert.equal(translateMessage('Notification marked as read', 'he'), 'ההתראה סומנה כנקראה');
        assert.equal(translateMessage('Notification marked as read', 'en'), 'Notification marked as read');
        assert.equal(translateMessage('Notification marked as unread', 'he'), 'ההתראה סומנה כלא נקראה');
        assert.equal(translateMessage('Notification marked as unread', 'en'), 'Notification marked as unread');
        assert.equal(translateMessage('All notifications marked as read', 'he'), 'כל ההתראות סומנו כנקראו');
        assert.equal(translateMessage('All notifications marked as read', 'en'), 'All notifications marked as read');
    });

    it('fully localizes shared billing text for owners and participants', () => {
        const owner = localizeNotification({
            type: 'SubscriptionBilling',
            title: 'Upcoming subscription billing',
            message: 'Netflix will be billed tomorrow (24/12/2026): total ILS 90.00, your share ILS 45.00.',
        }, 'he');
        assert.deepEqual(owner, {
            title: 'חיוב מנוי קרוב',
            message: 'המנוי Netflix יחויב מחר (24/12/2026): סך הכול ILS 90.00, חלקך בתשלום ILS 45.00.',
        });
        const participant = localizeNotification({
            type: 'SubscriptionBilling',
            title: 'Shared subscription payment reminder',
            message: 'Netflix will be billed tomorrow (24/12/2026). Please transfer your share of ILS 45.00 to the subscription owner.',
        }, 'he');
        assert.deepEqual(participant, {
            title: 'תזכורת תשלום למנוי משותף',
            message: 'המנוי Netflix יחויב מחר (24/12/2026). יש להעביר את חלקך בתשלום, ILS 45.00, לבעל המנוי.',
        });
    });

    const fixtures = [
        ['SubscriptionBilling', 'Upcoming subscription billing', 'Netflix will be billed tomorrow (23/12/2026): ILS 25.00', ['Netflix', '23/12/2026', 'ILS 25.00']],
        ['OfferEnding', 'Offer ends tomorrow: Netflix', 'The offer for Netflix ends tomorrow (2026-12-23). The subscription will then be billed at the regular rate (USD 15).', ['Netflix', '2026-12-23', 'USD 15']],
        ['WarrantyExpiring', 'Warranty expires tomorrow: iPhone', 'The warranty for iPhone expires tomorrow (2026-12-23).', ['iPhone', '2026-12-23']],
        ['WarrantyExpiring', 'Warranty expires in 30 days: iPhone', 'The warranty for iPhone expires in 30 days (2027-01-23).', ['iPhone', '2027-01-23', '30']],
        ['SharedInvite', 'Shared subscription invitation', 'You have been invited to join the shared subscription Netflix.', ['Netflix']],
        ['SharedInvite', 'Shared subscription invitation', 'You have been invited to join the shared subscription Netflix (total ILS 332.07, split equally among participants).', ['Netflix', 'ILS 332.07']],
        ['SharedUpdate', 'Invitation accepted', 'Dana has accepted your invitation to Netflix.', ['Dana', 'Netflix']],
        ['SharedUpdate', 'Invitation declined', 'Dana has declined your invitation to Netflix.', ['Dana', 'Netflix']],
        ['SharedUpdate', 'Removed from shared subscription', 'You have been removed from the shared subscription Netflix.', ['Netflix']],
        ['SharedUpdate', 'Participant left subscription', 'Dana has left the shared subscription Netflix. Your share has been recalculated.', ['Dana', 'Netflix']],
        ['SharedUpdate', 'Payment status updated', 'dana@example.com marked their share as paid for Netflix.', ['dana@example.com', 'Netflix']],
        ['SharedUpdate', 'Payment status updated', 'dana@example.com marked their share as unpaid for Netflix.', ['dana@example.com', 'Netflix']],
        ['SharedUpdate', 'Shared subscription updated', 'The details of the shared subscription Netflix have been updated.', ['Netflix']],
        ['SharedUpdate', 'Shared subscription canceled', 'The shared subscription Netflix has been canceled by its owner.', ['Netflix']],
    ];

    for (const [type, title, message, values] of fixtures) {
        it(`localizes ${title} (${message})`, () => {
            const input = Object.freeze({ type, title, message });
            assert.deepEqual(localizeNotification(input, 'en'), { title, message });
            const he = localizeNotification(input, 'he');
            assert.match(he.title, /[א-ת]/);
            assert.match(he.message, /[א-ת]/);
            for (const value of values) assert.ok(he.message.includes(value), value);
            assert.equal(input.message, message);
        });
    }

    it('does not translate arbitrary historical notification text', () => {
        const original = { type: 'SharedUpdate', title: 'Custom', message: 'User text' };
        assert.deepEqual(localizeNotification(original, 'he'), {
            title: 'Custom', message: 'User text',
        });
    });
});
