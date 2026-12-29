const env = require('../config/env');
const { AppError } = require('./AppError');

const { SUPPORTED_CURRENCIES } = require('../constants/currency.constants');

const roundAmount = (amount) => {
  const numeric = Number(amount);
  if (!Number.isFinite(numeric)) {
    return 0;
  }
  const rounded = Math.round(
  (numeric + Number.EPSILON * Math.max(1, Math.abs(numeric))) * 100
) / 100;
  return rounded === 0 ? 0 : rounded;
};

const getUsdToIlsRate = () => env.usdToIlsRate;

const convertToILS = (amount, currency, rate = env.usdToIlsRate) => {
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    throw new AppError(400, 'VALIDATION_ERROR', `Unsupported currency: ${currency}`);
  }

  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount === 0) {
    return 0;
  }

  if (currency === 'ILS') {
    return roundAmount(numericAmount);
  }

  return roundAmount(numericAmount * rate);
};

module.exports = {
  SUPPORTED_CURRENCIES,
  roundAmount,
  getUsdToIlsRate,
  convertToILS,
};