export function formatDisplayDate(value, locale = 'en-US') {
    if (!value) return '\u2014';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '\u2014';

    return new Intl.DateTimeFormat(locale, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(date);
}
