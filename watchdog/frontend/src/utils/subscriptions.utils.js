import { formatDisplayDate as formatDateForLocale } from './date.utils.js';
import i18n from '../i18n/index.js';

export const SUBSCRIPTION_CATEGORIES = [
    'Streaming',
    'Music',
    'Cloud',
    'Software',
    'Fitness',
    'Gaming',
    'News',
    'Other'
];

export const SUBSCRIPTION_CURRENCIES = [
    { value: 'ILS', label: 'ILS (₪)' },
    { value: 'USD', label: 'USD ($)' }
];

export const SUBSCRIPTION_FREQUENCIES = [
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' },
    { value: 'biennial', label: 'Every 2 Years' }
];

export const SUBSCRIPTION_STATUSES = ['Active', 'Trial', 'Introductory', 'Canceled'];

export const CATEGORY_COLORS = {
    Streaming: '#1c4937',
    Music: '#2e6f56',
    Cloud: '#4a8f73',
    Software: '#7a5c38',
    Fitness: '#b57b3c',
    Gaming: '#3d5a80',
    News: '#6c757d',
    Other: '#8d99ae'
};

export const STATUS_COLORS = {
    Active: '#1c4937',
    Trial: '#2b6cb0',
    Introductory: '#b7791f',
    Canceled: '#b33a3a'
};

export const formatCurrency = (amount, currency = 'ILS', language = i18n.resolvedLanguage) => {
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
    if (language === 'he') {
        const formatted = new Intl.NumberFormat('he-IL', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(safeAmount);

        return `\u2066${formatted} ${symbol}\u2069`;
    }

    return `${symbol}${safeAmount.toFixed(2)}`;
};

export const formatDate = (isoString, language = i18n.resolvedLanguage, includeYear = true) => {
    if (!isoString) {
        return '—';
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    return new Intl.DateTimeFormat(language === 'he' ? 'he-IL' : 'en-GB', {
        day: '2-digit',
        month: language === 'he' ? 'long' : 'short',
        year: includeYear ? 'numeric' : undefined,
        timeZone: 'UTC'
    }).format(date);
};

export const toDateInputValue = (isoString) => {
    if (!isoString) {
        return '';
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return '';
    }
    return date.toISOString().slice(0, 10);
};

export const getFrequencyLabel = (frequency) => {
    const found = SUBSCRIPTION_FREQUENCIES.find((item) => item.value === frequency);
    return found ? found.label : frequency;
};

const getValidTimestamp = (value) => {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    const timestamp = new Date(value).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
};

export const getNextChargeDate = (sub) => {
    if (sub.status === 'Canceled') {
        return null;
    }

    if (Object.hasOwn(sub, 'nextCharge')) {
        return getValidTimestamp(sub.nextCharge?.date) !== null
            ? sub.nextCharge.date
            : null;
    }

    if (getValidTimestamp(sub.nextInstallmentDate) !== null) {
        return sub.nextInstallmentDate;
    }

    return getValidTimestamp(sub.nextBillingDate) !== null
        ? sub.nextBillingDate
        : null;
};

export const getNextChargeAmount = (sub) => {
    if (sub.status === 'Canceled') return 0;

    if (Object.hasOwn(sub, 'nextCharge')) {
        const amount = Number(sub.nextCharge?.amount);
        return Number.isFinite(amount) && amount > 0 ? amount : 0;
    }

    // Compatibility with fixtures and older API responses.
    if (sub.status === 'Trial') return 0;

    const amount = Number(
        sub.isShared ? sub.personalShare : sub.totalActivePrice
    );

    if (!Number.isFinite(amount) || amount <= 0) {
        return 0;
    }

    const count = Number(sub.installmentsCount);

    if (
        sub.frequency === 'yearly' &&
        !sub.offer &&
        Number.isInteger(count) &&
        count >= 2 &&
        count <= 12
    ) {
        return amount / count;
    }

    return amount;
};

export const getNextChargeCurrency = (sub) =>
    sub.nextCharge?.currency || sub.offer?.currency || sub.currency;

export const getNextChargeTotalAmount = (sub) =>
    sub.nextCharge?.totalAmount ?? (
        sub.frequency === 'yearly' && !sub.offer && sub.installmentsCount > 1
            ? Number(sub.totalActivePrice) / sub.installmentsCount
            : sub.totalActivePrice
    );

export const getNextChargeFrequency = (sub) =>
    sub.nextCharge?.installmentsCount > 1
        ? 'monthly'
        : sub.nextCharge?.frequency || sub.offer?.frequency || sub.frequency;

export const getSubscriptionDisplayPrice = (sub) => {
    if (sub.status === 'Canceled') return null;

    const currency =
        sub.status === 'Trial' || sub.status === 'Introductory'
            ? sub.offer?.currency || sub.currency
            : sub.currency;

    const amount = sub.status === 'Trial'
        ? 0
        : sub.isShared && !sub.isOwner
            ? sub.personalShare
            : sub.totalActivePrice ?? sub.price;

    return { amount, currency };
};

/* Dashboard timeline */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const TIMELINE_DAYS = 21;

// "Dec 31"
export const formatShortDate = (value, language = i18n.resolvedLanguage) => {
    const timestamp = getValidTimestamp(value);
    if (timestamp === null) return '—';

    return new Intl.DateTimeFormat(language === 'he' ? 'he-IL' : 'en-US', {
        month: 'short',
        day: 'numeric',
        timeZone: 'UTC'
    }).format(new Date(timestamp));
};

export const getDaysUntil = (value, now = new Date()) => {
    const timestamp = getValidTimestamp(value);
    if (timestamp === null) return null;

    return Math.floor(timestamp / MS_PER_DAY) - Math.floor(now.getTime() / MS_PER_DAY);
};

export const formatDaysUntil = (days, language = i18n.resolvedLanguage) => {
    if (days == null || !Number.isFinite(days)) return '—';
    const t = i18n.getFixedT(language === 'he' ? 'he' : 'en');
    if (days === 0) return t('timeline.todayRelative');
    if (days === 1) return t('timeline.tomorrow');
    return t('timeline.inDays', { count: days });
};

const OFFER_END_LABELS = {
    Trial: 'timeline.trialEnds',
    Introductory: 'timeline.introEnds'
};

const getTimelineEvents = (sub, language) => {
    const chargeDate = getNextChargeDate(sub);
    const amount = getNextChargeAmount(sub);
    const events = [];

    if (chargeDate && amount > 0) {
        events.push({
            date: chargeDate,
            subscription: sub,
            label: sub.name,
            amount,
            currency: getNextChargeCurrency(sub)
        });
    }

    const offerLabel = OFFER_END_LABELS[sub.status];
    if (offerLabel && getValidTimestamp(sub.offer?.endDate) !== null) {
        const label = i18n.getFixedT(language === 'he' ? 'he' : 'en')(offerLabel, { name: sub.name });
        const sameDayCharge = events.find((event) =>
            getDaysUntil(event.date, new Date(sub.offer.endDate)) === 0);

        if (sameDayCharge) {
            sameDayCharge.label = label;
        } else {
            events.push({ date: sub.offer.endDate, subscription: sub, label, amount: 0 });
        }
    }

    return events;
};

/*
 * The charges and ending offers of the next three weeks, one stop per day.
 * Today is always the first stop.
 */
export const buildTimeline = (subscriptions, now = new Date(), language = i18n.resolvedLanguage) => {
    const eventsByDay = new Map([[0, []]]);

    for (const sub of subscriptions) {
        if (sub.status === 'Canceled') continue;

        for (const { date, ...event } of getTimelineEvents(sub, language)) {
            const day = getDaysUntil(date, now);
            if (day < 0 || day > TIMELINE_DAYS) continue;
            if (!eventsByDay.has(day)) eventsByDay.set(day, []);
            eventsByDay.get(day).push(event);
        }
    }

    return [...eventsByDay.entries()]
        .sort(([dayA], [dayB]) => dayA - dayB)
        .map(([day, events]) => ({
            day,
            date: new Date(now.getTime() + day * MS_PER_DAY).toISOString(),
            events
        }));
};

export const filterAndSortSubscriptions = (
    subscriptions,
    {
        search = '',
        status = 'ALL',
        category = 'ALL',
        ownership = 'ALL',
        sortBy = 'nextBillingDate',
        sortOrder = 'asc'
    } = {}
) => {
    const normalizedQuery = search.trim().toLowerCase();

    const filtered = subscriptions.filter((sub) => {
        if (status !== 'ALL' && sub.status !== status) {
            return false;
        }
        if (category !== 'ALL' && sub.category !== category) {
            return false;
        }
        if (ownership === 'SHARED' && !sub.isShared) {
            return false;
        }
        if (ownership === 'PERSONAL' && sub.isShared) {
            return false;
        }
        if (normalizedQuery) {
            const searchableValues = [
                sub.name,
                sub.category,
                sub.nextBillingDate,
                sub.offer?.endDate,
                getNextChargeDate(sub),
                formatDate(getNextChargeDate(sub)),
                formatDate(sub.nextBillingDate),
                formatDate(sub.offer?.endDate)
            ];

            const matches = searchableValues.some(value =>
                String(value || '')
                    .toLowerCase()
                    .includes(normalizedQuery)
            );

            if (!matches) {
                return false;
            }
        }
        return true;
    });

    const direction = sortOrder === 'desc' ? -1 : 1;

    return [...filtered].sort((a, b) => {
        // Keep Canceled subscriptions consistently at the bottom across all sort options
        const aCanceled = a.status === 'Canceled';
        const bCanceled = b.status === 'Canceled';
        if (aCanceled !== bCanceled) {
            return aCanceled ? 1 : -1;
        }

        if (sortBy === 'name') {
            return direction * (a.name || '').localeCompare(b.name || '');
        }
        if (sortBy === 'currentMonthExpectedILS') {
            return (
                direction *
                ((Number(a.currentMonthExpectedILS) || 0) -
                    (Number(b.currentMonthExpectedILS) || 0))
            );
        }
        if (sortBy === 'personalShareILS') {
            return (
                direction *
                ((Number(a.personalShareILS) || 0) - (Number(b.personalShareILS) || 0))
            );
        }

        // Sort by the next installment when available, otherwise by the billing date.
        // Missing or invalid dates always appear last.
        const dateA = getValidTimestamp(getNextChargeDate(a));
        const dateB = getValidTimestamp(getNextChargeDate(b));

        if (dateA === null && dateB === null) {
            return 0;
        }
        if (dateA === null) {
            return 1;
        }
        if (dateB === null) {
            return -1;
        }

        return direction * (dateA - dateB);
    });
};

export const buildCategoryChartData = (subscriptions) => {
    const totalsByCategory = new Map();
    let grandTotalILS = 0;

    for (const sub of subscriptions) {
        const expected = Number(sub.currentMonthExpectedILS) || 0;
        if (expected <= 0) {
            continue;
        }
        const cat = sub.category || 'Other';
        totalsByCategory.set(cat, (totalsByCategory.get(cat) || 0) + expected);
        grandTotalILS += expected;
    }

    if (grandTotalILS <= 0) {
        return [];
    }

    return Array.from(totalsByCategory.entries())
        .map(([category, amountILS]) => {
            const roundedAmount = Math.round((amountILS + Number.EPSILON) * 100) / 100;
            const percentage = Math.round((amountILS / grandTotalILS) * 1000) / 10;
            return {
                category,
                amountILS: roundedAmount,
                percentage,
                color: CATEGORY_COLORS[category] || CATEGORY_COLORS.Other
            };
        })
        .sort((a, b) => b.amountILS - a.amountILS);
};

export const buildStatusChartData = (subscriptions) => {
    const total = subscriptions.length;
    return SUBSCRIPTION_STATUSES.map((status) => {
        const count = subscriptions.filter((sub) => sub.status === status).length;
        const percentage = total > 0 ? Math.round((count / total) * 1000) / 10 : 0;
        return {
            status,
            count,
            percentage,
            color: STATUS_COLORS[status]
        };
    });
};

export const isValidPriceInput = (value) =>
    /^\d*(?:\.\d{0,2})?$/.test(value);

export const isValidPrice = (value) =>
    /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) &&
    Number.isFinite(Number(value));

export const getOfferEndDate = (start, mode, days, end) => {
    if (!start) return null;

    const startTime = new Date(`${start}T00:00:00.000Z`).getTime();
    if (!Number.isFinite(startTime)) return null;

    if (mode === 'endDate') {
        if (!end) return null;
        const endTime = new Date(`${end}T00:00:00.000Z`).getTime();
        return Number.isFinite(endTime) && endTime >= startTime
            ? new Date(endTime)
            : null;
    }

    const duration = Number(days);
    if (!Number.isInteger(duration) || duration < 1) return null;

    const result = new Date(startTime + duration * 86400000);
    return Number.isFinite(result.getTime()) ? result : null;
};

// Telling an edited name ("Netflix" -> "Netflix Family") from a different one:
// an edit keeps at least two letters at the start or the end.
export const isNameReplaced = (previousName, nextName) => {
    const previous = previousName.trim().toLowerCase();
    const next = nextName.trim().toLowerCase();

    if (!next) return true;
    if (!previous) return false;

    return previous.slice(0, 2) !== next.slice(0, 2) &&
        previous.slice(-2) !== next.slice(-2);
};

export const formatDisplayDate = (value, locale = i18n.resolvedLanguage === 'he' ? 'he-IL' : 'en-US') =>
    formatDateForLocale(value, locale);
