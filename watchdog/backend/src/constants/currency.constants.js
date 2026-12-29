const SUPPORTED_CURRENCIES = Object.freeze(['ILS', 'USD']);
const DEFAULT_CURRENCY = 'ILS';

const isSupportedCurrency = currency =>
    SUPPORTED_CURRENCIES.includes(currency);

const normalizeCurrency = currency =>
    isSupportedCurrency(currency) ? currency : DEFAULT_CURRENCY;

module.exports = {
    SUPPORTED_CURRENCIES,
    DEFAULT_CURRENCY,
    isSupportedCurrency,
    normalizeCurrency,
};
