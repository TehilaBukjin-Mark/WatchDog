import { isSupportedCurrency } from '../i18n/currencyPreference.js';

export function convertDisplayAmount(amount, from, to, rate) {
    if (
        amount === null ||
        amount === undefined ||
        (typeof amount === 'string' && !amount.trim()) ||
        !isSupportedCurrency(from) ||
        !isSupportedCurrency(to)
    ) {
        return null;
    }

    const numeric = Number(amount);

    if (!Number.isFinite(numeric)) return null;
    if (from === to) return numeric;

    const exchangeRate = Number(rate);

    if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) {
        return null;
    }

    return from === 'USD'
        ? numeric * exchangeRate
        : numeric / exchangeRate;
}
