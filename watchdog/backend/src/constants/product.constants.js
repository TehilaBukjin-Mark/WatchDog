const MAX_PRODUCT_DOCUMENTS = 5;

const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_MIME_TYPES = Object.freeze([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
]);

const DOCUMENT_TYPES = Object.freeze([
    'Receipt',
    'WarrantyCertificate',
    'ProductImage',
]);

module.exports = Object.freeze({
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE,
    ALLOWED_MIME_TYPES,
    DOCUMENT_TYPES,
});