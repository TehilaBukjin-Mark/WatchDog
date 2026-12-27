import { useTranslation } from 'react-i18next';
import {
    formatLocalizedDate,
    formatLocalizedCurrency
} from '../i18n/formatters.js';

export default function useLocalizedFormatters() {
    const { i18n } = useTranslation();

    const language =
        i18n.resolvedLanguage === 'he' ? 'he' : 'en';

    return {
        language,
        formatDate: (value, options) =>
            formatLocalizedDate(value, language, options),

        formatCurrency: (amount, currency = 'ILS') =>
            formatLocalizedCurrency(amount, currency, language)
    };
}