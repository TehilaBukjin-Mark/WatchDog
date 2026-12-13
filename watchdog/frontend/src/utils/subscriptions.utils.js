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
    { value: 'monthly', label: 'Monthly' },
    { value: 'yearly', label: 'Yearly' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'daily', label: 'Daily' },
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

export const formatCurrency = (amount, currency = 'ILS') => {
    const numeric = Number(amount);
    const safeAmount = Number.isFinite(numeric) ? numeric : 0;
    const symbol = currency === 'USD' ? '$' : '₪';
    return `${symbol}${safeAmount.toFixed(2)}`;
};

export const formatDate = (isoString) => {
    if (!isoString) {
        return '—';
    }
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) {
        return '—';
    }
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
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
            const nameMatch = (sub.name || '').toLowerCase().includes(normalizedQuery);
            const categoryMatch = (sub.category || '').toLowerCase().includes(normalizedQuery);
            if (!nameMatch && !categoryMatch) {
                return false;
            }
        }
        return true;
    });

    const direction = sortOrder === 'desc' ? -1 : 1;

    return [...filtered].sort((a, b) => {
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
        // Default: nextBillingDate (keep Canceled items at the bottom when sorting ascending)
        if (sortBy === 'nextBillingDate' && sortOrder === 'asc') {
            if (a.status === 'Canceled' && b.status !== 'Canceled') return 1;
            if (a.status !== 'Canceled' && b.status === 'Canceled') return -1;
        }
        const dateA = new Date(a.nextBillingDate || 0).getTime();
        const dateB = new Date(b.nextBillingDate || 0).getTime();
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