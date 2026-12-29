import { saveAccountPreference } from './languagePreference.js';

export const SUPPORTED_CURRENCIES = Object.freeze(['ILS', 'USD']);
export const DEFAULT_CURRENCY = 'ILS';

export const isSupportedCurrency = currency =>
    SUPPORTED_CURRENCIES.includes(currency);

export const normalizeCurrency = currency =>
    isSupportedCurrency(currency) ? currency : DEFAULT_CURRENCY;

export async function saveAccountCurrency(currency, updateProfile) {
    if (!isSupportedCurrency(currency)) {
        throw new Error('Unsupported currency');
    }

    return saveAccountPreference(
        'preferredCurrency', currency, updateProfile, 'currency'
    );
}
