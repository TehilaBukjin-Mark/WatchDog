export const getLocale = (language = 'en') =>
    language === 'he' ? 'he-IL' : 'en-GB';

export function formatLocalizedDate(
    value,
    language = 'en',
    { includeYear = true } = {}
) {
    if (!value) return '—';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '—';
    }

    return new Intl.DateTimeFormat(getLocale(language), {
        day: '2-digit',
        month: 'short',
        ...(includeYear ? { year: 'numeric' } : {}),
        timeZone: 'UTC'
    }).format(date);
}

export function formatLocalizedCurrency(
    amount,
    currency = 'ILS',
    language = 'en'
) {
    if (
        amount === null ||
        amount === undefined ||
        (typeof amount === 'string' && amount.trim() === '')
    ) {
        return '—';
    }

    const numeric = Number(amount);

    if (!Number.isFinite(numeric)) {
        return '—';
    }

    const safeAmount = Object.is(numeric, -0) ? 0 : numeric;
    const symbol = currency === 'USD' ? '$' : '₪';

    const formatted = new Intl.NumberFormat(getLocale(language), {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
        useGrouping: language === 'he'
    }).format(safeAmount);

    return language === 'he'
        ? `${formatted}\u00A0${symbol}`
        : `${symbol}${formatted}`;
}