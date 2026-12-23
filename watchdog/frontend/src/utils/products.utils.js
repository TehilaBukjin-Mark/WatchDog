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

export function formatDate(isoValue) {
    if (!isoValue) return '—';
    const date = new Date(isoValue);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(date);
}

export function formatShortMonthDate(isoValue) {
    if (!isoValue) return '—';
    const date = new Date(isoValue);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('en-US', {
        day: 'numeric',
        month: 'short',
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

    if (diffMinutes < 1) return 'Just now';
    if (diffMinutes < 60) return `${diffMinutes} min ago`;
    if (diffHours < 24) return `${diffHours} hr ago`;
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;

    return new Intl.DateTimeFormat('en-GB', {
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

    if (!Number.isSafeInteger(monthsToAdd)) return null;

    const end = new Date(start.getTime());
    end.setUTCDate(1);
    end.setUTCMonth(end.getUTCMonth() + monthsToAdd);

    if (Number.isNaN(end.getTime())) return null;

    const lastDayOfMonth = new Date(end.getTime());
    lastDayOfMonth.setUTCMonth(lastDayOfMonth.getUTCMonth() + 1, 0);

    end.setUTCDate(Math.min(originalDay, lastDayOfMonth.getUTCDate()));

    return Number.isNaN(end.getTime()) ? null : end;
}

export function getWarrantyDisplayMeta(product) {
    const rawDays = product?.daysUntilExpiration;
    const days = rawDays == null || rawDays === ''
        ? Number.NaN
        : Number(rawDays);
    const isExpired = Boolean(product?.isWarrantyExpired) || (Number.isFinite(days) && days < 0);

    if (isExpired) {
        const overdueDays = Number.isFinite(days) ? Math.abs(Math.round(days)) : 0;
        return {
            key: 'expired',
            variant: 'danger',
            label: 'Expired',
            subLabel:
                overdueDays === 0
                    ? 'Expired Today'
                    : overdueDays === 1
                        ? 'Expired 1 day ago'
                        : `Expired ${overdueDays} days ago`,
        };
    }

    if (Number.isFinite(days) && days <= EXPIRING_SOON_DAYS_THRESHOLD) {
        return {
            key: 'expiringSoon',
            variant: 'warning',
            label: 'Expiring Soon',
            subLabel:
                days === 0
                    ? 'Expires Today'
                    : days === 1
                    ? '1 day remaining'
                    : `${Math.round(days)} days remaining`,
        };
    }

    return {
        key: 'active',
        variant: 'success',
        label: 'Active',
        subLabel: Number.isFinite(days) ? `${Math.round(days)} days remaining` : 'Active Warranty',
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
            summary.active += 1;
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
        const aExpired = getWarrantyDisplayMeta(a).key === 'expired';
        const bExpired = getWarrantyDisplayMeta(b).key === 'expired';

        // Expired products stay last regardless of sort field or direction.
        if (aExpired !== bExpired) {
            return aExpired ? 1 : -1;
        }

        if (sortBy === 'name') {
            return (a.name || '').localeCompare(b.name || '', 'en', { sensitivity: 'base' }) * direction;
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
        return 'No file selected';
    }

    if (file.size === 0) {
        return `File "${file.name}" is empty (0 bytes)`;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
        return `File "${file.name}" exceeds the ${MAX_FILE_SIZE_MB}MB limit`;
    }

    if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(file.type)) {
        return `Unsupported file type for "${file.name}" (allowed: JPG, PNG, WEBP, PDF)`;
    }

    if (documentType === 'ProductImage' && !ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
        return `Product image ("${file.name}") must be an image file (JPG, PNG, WEBP)`;
    }

    return null;
}

export function formatFileSize(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}