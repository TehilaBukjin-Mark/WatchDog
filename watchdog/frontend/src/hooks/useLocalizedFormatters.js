import { useContext, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
    formatLocalizedDate,
    formatLocalizedCurrency
} from '../i18n/formatters.js';
import { AuthContext } from '../context/AuthContext.jsx';
import usePageData from '../context/pageData.context.js';
import { normalizeCurrency } from '../i18n/currencyPreference.js';
import { convertDisplayAmount } from '../utils/currency.utils.js';

export default function useLocalizedFormatters() {
    const { i18n } = useTranslation();
    const auth = useContext(AuthContext);
    const { exchangeRateUsdToIls } = usePageData();

    const language =
        i18n.resolvedLanguage === 'he' ? 'he' : 'en';

    const displayCurrency = auth?.user
        ? normalizeCurrency(auth.user.preferredCurrency)
        : null;

    const convertToDisplayCurrency = useCallback(
        (amount, sourceCurrency = 'ILS') =>
            convertDisplayAmount(
                amount,
                sourceCurrency,
                displayCurrency || sourceCurrency,
                exchangeRateUsdToIls
            ),
        [displayCurrency, exchangeRateUsdToIls]
    );

    const formatDisplayCurrency = useCallback(
        (amount, sourceCurrency = 'ILS') =>
            formatLocalizedCurrency(
                convertToDisplayCurrency(amount, sourceCurrency),
                displayCurrency || sourceCurrency,
                language
            ),
        [convertToDisplayCurrency, displayCurrency, language]
    );

    return {
        language,
        displayCurrency,
        exchangeRateUsdToIls,
        convertToDisplayCurrency,
        formatDisplayCurrency,

        formatDate: (value, options) =>
            formatLocalizedDate(value, language, options),

        formatCurrency: (amount, currency = 'ILS') =>
            formatLocalizedCurrency(amount, currency, language)
    };
}
