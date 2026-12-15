import {
    MAX_FILE_SIZE_BYTES,
    MAX_FILE_SIZE_MB,
    ALLOWED_DOCUMENT_MIME_TYPES,
    ALLOWED_IMAGE_MIME_TYPES,
    EXPIRING_SOON_DAYS_THRESHOLD,
} from '../constants/product.constants.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function toUtcDayStart(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return null;
    date.setUTCHours(0, 0, 0, 0);
    return date;
}

export function toDateInputValue(isoValue) {
    if (!isoValue) return '';
    const date = new Date(isoValue);
    if (Number.isNaN(date.getTime())) return '';
    return date.toISOString().slice(0, 10);
}

export function formatHebrewDate(isoValue) {
    if (!isoValue) return '—';
    const date = new Date(isoValue);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('he-IL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(date);
}

export function formatRelativeNotificationTime(isoValue) {
    if (!isoValue) return '';
    const date = new Date(isoValue);
    if (Number.isNaN(date.getTime())) return '';

    const now = Date.now();
    const diffMs = now - date.getTime();
    const diffMinutes = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / MS_PER_DAY);

    if (diffMinutes < 1) return 'הרגע';
    if (diffMinutes < 60) return `לפני ${diffMinutes} דקות`;
    if (diffHours < 24) return `לפני ${diffHours} שעות`;
    if (diffDays === 1) return 'אתמול';
    if (diffDays < 7) return `לפני ${diffDays} ימים`;

    return new Intl.DateTimeFormat('he-IL', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
    }).format(date);
}

export function calculateWarrantyEndDateFromDuration(purchaseDateStr, durationValue, durationUnit) {
    const start = toUtcDayStart(purchaseDateStr);
    const amount = Number(durationValue);

    if (!start || !Number.isSafeInteger(amount) || amount <= 0) {
        return null;
    }

    if (!['months', 'years'].includes(durationUnit)) {
        return null;
    }

    const originalDay = start.getUTCDate();
    const monthsToAdd = durationUnit === 'years' ? amount * 12 : amount;

    const end = new Date(start.getTime());
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + monthsToAdd);

    if (Number.isNaN(end.getTime())) return null;

    const lastDayOfMonth = new Date(end.getTime());
    lastDayOfMonth.setUTCMonth(lastDayOfMonth.getUTCMonth() + 1, 0);

    end.setUTCDate(Math.min(originalDay, lastDayOfMonth.getUTCDate()));
    return end;
}

export function getWarrantyDisplayMeta(product) {
    const days = Number(product?.daysUntilExpiration);
    const isExpired = Boolean(product?.isWarrantyExpired) || (Number.isFinite(days) && days < 0);

    if (isExpired) {
        const overdueDays = Number.isFinite(days) ? Math.abs(Math.round(days)) : 0;
        return {
            key: 'expired',
            variant: 'danger',
            label: 'פג תוקף',
            subLabel: overdueDays === 0 ? 'פג היום' : `פג לפני ${overdueDays} ימים`,
        };
    }

    if (Number.isFinite(days) && days <= EXPIRING_SOON_DAYS_THRESHOLD) {
        return {
            key: 'expiringSoon',
            variant: 'warning',
            label: 'פג תוקף בקרוב',
            subLabel:
                days === 0
                    ? 'פג תוקף היום'
                    : days === 1
                    ? 'נותר יום אחד'
                    : `נותרו ${Math.round(days)} ימים`,
        };
    }

    return {
        key: 'active',
        variant: 'success',
        label: 'בתוקף',
        subLabel: Number.isFinite(days) ? `נותרו ${Math.round(days)} ימים` : 'אחריות פעילה',
    };
}

export function computeProductsSummary(products = []) {
    const summary = {
        total: products.length,
        active: 0,
        expiringSoon: 0,
        expired: 0,
    };

    for (const product of products) {
        const meta = getWarrantyDisplayMeta(product);
        if (meta.key === 'expired') {
            summary.expired += 1;
        } else if (meta.key === 'expiringSoon') {
            summary.expiringSoon += 1;
        } else {
            summary.active += 1;
        }
    }

    return summary;
}

export function filterAndSortProducts(
    products = [],
    { search = '', status = 'ALL', sortBy = 'warrantyEndDate', sortOrder = 'asc' } = {}
) {
    const normalizedSearch = search.trim().toLowerCase();

    const filtered = products.filter((product) => {
        if (status !== 'ALL') {
            const meta = getWarrantyDisplayMeta(product);
            if (status === 'ACTIVE' && meta.key === 'expired') return false;
            if (status === 'EXPIRING_SOON' && meta.key !== 'expiringSoon') return false;
            if (status === 'EXPIRED' && meta.key !== 'expired') return false;
        }

        if (normalizedSearch) {
            const haystack = [product.name, product.storeName, product.notes]
                .filter(Boolean)
                .join(' ')
                .toLowerCase();

            if (!haystack.includes(normalizedSearch)) {
                return false;
            }
        }

        return true;
    });

    const direction = sortOrder === 'desc' ? -1 : 1;

    return [...filtered].sort((a, b) => {
        if (sortBy === 'name') {
            return (a.name || '').localeCompare(b.name || '', 'he', { sensitivity: 'base' }) * direction;
        }

        const field = sortBy === 'purchaseDate' ? 'purchaseDate' : 'warrantyEndDate';
        const timeA = a[field] ? new Date(a[field]).getTime() : Number.NaN;
        const timeB = b[field] ? new Date(b[field]).getTime() : Number.NaN;

        const validA = Number.isFinite(timeA);
        const validB = Number.isFinite(timeB);

        if (!validA && !validB) return 0;
        if (!validA) return 1;
        if (!validB) return -1;

        return (timeA - timeB) * direction;
    });
}

export function validateSingleDocumentFile(file, documentType = 'Receipt') {
    if (!file) {
        return 'לא נבחר קובץ';
    }

    if (file.size === 0) {
        return `הקובץ "${file.name}" ריק (0 bytes)`;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        return `הקובץ "${file.name}" חורג מהגודל המותר (${MAX_FILE_SIZE_MB}MB)`;
    }

    if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(file.type)) {
        return `סוג הקובץ "${file.name}" אינו נתמך (מותר: JPG, PNG, WEBP, PDF)`;
    }

    if (documentType === 'ProductImage' && !ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
        return `תמונת מוצר ("${file.name}") חייבת להיות קובץ תמונה (JPG, PNG, WEBP)`;
    }

    return null;
}

export function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}