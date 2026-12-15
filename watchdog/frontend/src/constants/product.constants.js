export const MAX_PRODUCT_DOCUMENTS = 5;
export const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5MB
export const MAX_FILE_SIZE_MB = 5;

export const ALLOWED_DOCUMENT_MIME_TYPES = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
]);

export const ALLOWED_IMAGE_MIME_TYPES = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
]);

export const DOCUMENT_TYPE_OPTIONS = Object.freeze([
    { value: 'Receipt', label: 'קבלה / חשבונית' },
    { value: 'WarrantyCertificate', label: 'תעודת אחריות' },
    { value: 'ProductImage', label: 'תמונת מוצר' },
]);

export const DOCUMENT_TYPE_LABELS = Object.freeze({
    Receipt: 'קבלה / חשבונית',
    WarrantyCertificate: 'תעודת אחריות',
    ProductImage: 'תמונת מוצר',
});

export const WARRANTY_DURATION_UNITS = Object.freeze([
    { value: 'months', label: 'חודשים' },
    { value: 'years', label: 'שנים' },
]);

export const EXPIRING_SOON_DAYS_THRESHOLD = 30;