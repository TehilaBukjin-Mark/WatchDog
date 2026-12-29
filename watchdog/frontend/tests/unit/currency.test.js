import test from 'node:test';
import assert from 'node:assert/strict';

import { convertDisplayAmount } from '../../src/utils/currency.utils.js';

import {
    DEFAULT_CURRENCY,
    normalizeCurrency,
    isSupportedCurrency,
    saveAccountCurrency
} from '../../src/i18n/currencyPreference.js';

import {
    formatNotificationMessage
} from '../../src/utils/notifications.utils.js';

const RATE = 3.65;

test('converts USD to ILS', () => {
    assert.equal(convertDisplayAmount(100, 'USD', 'ILS', RATE), 365);
});

test('converts ILS to USD', () => {
    assert.equal(convertDisplayAmount(365, 'ILS', 'USD', RATE), 100);
});

test('does not convert when currencies are identical', () => {
    assert.equal(convertDisplayAmount(100, 'ILS', 'ILS', RATE), 100);
    assert.equal(convertDisplayAmount(100, 'USD', 'USD', RATE), 100);
});

test('does not round before formatting', () => {
    assert.equal(
        convertDisplayAmount(100, 'ILS', 'USD', RATE),
        100 / RATE
    );
});

test('handles zero amounts', () => {
    assert.equal(convertDisplayAmount(0, 'ILS', 'USD', RATE), 0);
});

test('rejects invalid exchange rates', () => {
    for (const rate of [0, -1, null, undefined, NaN, Infinity]) {
        assert.equal(convertDisplayAmount(100, 'USD', 'ILS', rate), null);
    }
});

test('rejects invalid amounts', () => {
    for (const amount of [null, undefined, '', 'abc', NaN, Infinity]) {
        assert.equal(convertDisplayAmount(amount, 'ILS', 'USD', RATE), null);
    }
});

test('rejects unsupported currencies', () => {
    assert.equal(convertDisplayAmount(100, 'EUR', 'ILS', RATE), null);
    assert.equal(convertDisplayAmount(100, 'ILS', 'EUR', RATE), null);
});

test('normalizes missing and unsupported currency preferences', () => {
    assert.equal(DEFAULT_CURRENCY, 'ILS');
    assert.equal(normalizeCurrency(undefined), 'ILS');
    assert.equal(normalizeCurrency('EUR'), 'ILS');
    assert.equal(normalizeCurrency('USD'), 'USD');
});

test('validates supported currencies', () => {
    assert.equal(isSupportedCurrency('ILS'), true);
    assert.equal(isSupportedCurrency('USD'), true);
    assert.equal(isSupportedCurrency('EUR'), false);
});

test('saves account currency using existing profile API', async () => {
    const result = await saveAccountCurrency('USD', async payload => {
        assert.deepEqual(payload, { preferredCurrency: 'USD' });
        return { data: { user: { preferredCurrency: 'USD' } } };
    });

    assert.equal(result, 'USD');
});

test('rejects unsupported account currency', async () => {
    await assert.rejects(
        () => saveAccountCurrency('EUR', async () => {
            assert.fail('API must not be called');
        })
    );
});

test('rejects unconfirmed account currency update', async () => {
    await assert.rejects(
        () => saveAccountCurrency('USD', async () => ({
            data: { user: { preferredCurrency: 'ILS' } }
        }))
    );
});

test('converts notification amounts and preserves dates', () => {
    const result = formatNotificationMessage(
        'Billing on 2026-12-29: ILS 29.90.',
        (amount, currency) =>
            '$' + convertDisplayAmount(amount, currency, 'USD', RATE).toFixed(2)
    );

    assert.equal(result, 'Billing on 2026-12-29: $8.19.');
});

test('converts multiple amounts in shared notifications', () => {
    const result = formatNotificationMessage(
        'Total USD 100, your share USD 25.',
        (amount, currency) =>
            '\u20AA' + convertDisplayAmount(amount, currency, 'ILS', RATE).toFixed(2)
    );

    assert.equal(result, 'Total \u20AA365.00, your share \u20AA91.25.');
});

test('converts existing notification currency symbols', () => {
    const result = formatNotificationMessage(
        'Billing: \u20AA29.90',
        (amount, currency) =>
            '$' + convertDisplayAmount(amount, currency, 'USD', RATE).toFixed(2)
    );

    assert.equal(result, 'Billing: $8.19');
});

test('preserves warranty notifications without money', () => {
    const message = 'Warranty expires in 30 days on 2027-01-29.';

    assert.equal(
        formatNotificationMessage(message, () => {
            assert.fail('No currency conversion is needed');
        }),
        message
    );
});

test('preserves legacy notification formatter behavior', () => {
    assert.equal(
        formatNotificationMessage('Billing: ILS 29.9'),
        'Billing: \u20AA29.9'
    );
});
