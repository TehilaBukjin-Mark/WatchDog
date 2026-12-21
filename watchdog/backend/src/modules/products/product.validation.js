const { isISO8601 } = require('validator');
const { AppError } = require('../../utils/AppError');

const {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE,
    ALLOWED_MIME_TYPES,
    DOCUMENT_TYPES,
} = require('../../constants/product.constants');

function validationError(field, message) {
    throw new AppError(
        400,
        'VALIDATION_ERROR',
        message,
        [{ field, message }]
    );
}

function validateString(value, field, required = false) {
    if (value == null && !required) {
        return null;
    }

    if (typeof value !== 'string') {
        validationError(field, `${field} must be a string`);
    }

    const normalized = value.trim();

    if (required && !normalized) {
        validationError(field, `${field} is required`);
    }

    return normalized || null;
}

function validateDate(value, field) {
    if (
        typeof value !== 'string' ||
        !isISO8601(value, {
            strict: true,
            strictSeparator: true,
        })
    ) {
        validationError(field, `${field} must be a valid ISO date`);
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        validationError(field, `${field} is invalid`);
    }

    date.setUTCHours(0, 0, 0, 0);

    if (field === 'purchaseDate') {
        const today = new Date();
        today.setUTCHours(0, 0, 0, 0);

        if (date > today) {
            validationError(
                field,
                'Purchase date cannot be in the future'
            );
        }
    }

    return date;
}

function validateWarranty(body, required = false) {
    const hasEndDate = Object.hasOwn(body, 'warrantyEndDate');
    const hasValue = Object.hasOwn(body, 'warrantyDurationValue');
    const hasUnit = Object.hasOwn(body, 'warrantyDurationUnit');

    if (hasEndDate && (hasValue || hasUnit)) {
        validationError(
            'warrantyEndDate',
            'Provide either a warranty end date or a warranty duration'
        );
    }

    if (hasEndDate) {
        return {
            warrantyEndDate: validateDate(
                body.warrantyEndDate,
                'warrantyEndDate'
            ),
        };
    }

    if (hasValue || hasUnit) {
        const rawValue = body.warrantyDurationValue;

        const durationValue =
            typeof rawValue === 'string' && /^\d+$/.test(rawValue)
                ? Number(rawValue)
                : rawValue;

        if (
            !Number.isSafeInteger(durationValue) ||
            durationValue <= 0
        ) {
            validationError(
                'warrantyDurationValue',
                'Warranty duration must be a positive integer'
            );
        }

        if (!['months', 'years'].includes(body.warrantyDurationUnit)) {
            validationError(
                'warrantyDurationUnit',
                'Warranty duration unit must be months or years'
            );
        }

        return {
            warrantyDurationValue: durationValue,
            warrantyDurationUnit: body.warrantyDurationUnit,
        };
    }

    if (required) {
        throw new AppError(
            422,
            'WARRANTY_REQUIRED',
            'Warranty information is required'
        );
    }

    return {};
}

function validateCreateProduct(body) {
    body = body || {};

    return {
        name: validateString(body.name, 'name', true),
        purchaseDate: validateDate(
            body.purchaseDate,
            'purchaseDate'
        ),
        storeName: validateString(body.storeName, 'storeName'),
        notes: validateString(body.notes, 'notes'),
        ...validateWarranty(body, true),
    };
}

function validateUpdateProduct(body) {
    body = body || {};

    const result = {};

    if (Object.hasOwn(body, 'name')) {
        result.name = validateString(body.name, 'name', true);
    }

    if (Object.hasOwn(body, 'purchaseDate')) {
        result.purchaseDate = validateDate(
            body.purchaseDate,
            'purchaseDate'
        );
    }

    for (const field of ['storeName', 'notes']) {
        if (Object.hasOwn(body, field)) {
            result[field] = validateString(body[field], field);
        }
    }

    Object.assign(result, validateWarranty(body));

    if (Object.keys(result).length === 0) {
        validationError('body', 'No valid fields to update');
    }

    return result;
}

function hasValidFileSignature(file) {
    const buffer = file.buffer;

    switch (file.mimetype) {
        case 'image/jpeg':
            return buffer.length >= 3 &&
                buffer[0] === 0xff &&
                buffer[1] === 0xd8 &&
                buffer[2] === 0xff;

        case 'image/png':
            return buffer.length >= 8 &&
                buffer.subarray(0, 8).equals(
                    Buffer.from([
                        0x89, 0x50, 0x4e, 0x47,
                        0x0d, 0x0a, 0x1a, 0x0a,
                    ])
                );

        case 'image/webp':
            return buffer.length >= 12 &&
                buffer.toString('ascii', 0, 4) === 'RIFF' &&
                buffer.toString('ascii', 8, 12) === 'WEBP';

        case 'application/pdf':
            return buffer.length >= 5 &&
                buffer.toString('ascii', 0, 5) === '%PDF-';

        default:
            return false;
    }
}

function validateDocuments(
    files = [],
    documentTypes,
    required = false
) {
    if (!Array.isArray(files)) {
        validationError('files', 'Files must be an array');
    }

    if (required && files.length === 0) {
        validationError('files', 'At least one file is required');
    }

    if (files.length > MAX_PRODUCT_DOCUMENTS) {
        throw new AppError(
            400,
            'MAX_FILES_EXCEEDED',
            `A product can contain up to ${MAX_PRODUCT_DOCUMENTS} documents`
        );
    }

    let types = documentTypes;

    if (typeof types === 'string') {
        try {
            types = JSON.parse(types);
        } catch {
            validationError(
                'documentTypes',
                'Document types must be a valid JSON array'
            );
        }
    }

    if (types === undefined) {
        types = files.map(() => 'Receipt');
    }

    if (
        !Array.isArray(types) ||
        types.length !== files.length ||
        !types.every(type => DOCUMENT_TYPES.includes(type))
    ) {
        validationError(
            'documentTypes',
            'Each file must have a valid document type'
        );
    }

    return files.map((file, index) => {
        if (
            !file ||
            !Buffer.isBuffer(file.buffer) ||
            file.buffer.length === 0
        ) {
            validationError('files', 'Invalid file content');
        }

        if (file.buffer.length > MAX_FILE_SIZE) {
            throw new AppError(
                400,
                'FILE_TOO_LARGE',
                'File size exceeds the allowed limit'
            );
        }

        if (
            !ALLOWED_MIME_TYPES.includes(file.mimetype) ||
            !hasValidFileSignature(file)
        ) {
            throw new AppError(
                400,
                'INVALID_FILE_TYPE',
                'Unsupported or invalid file type'
            );
        }

        if (
            types[index] === 'ProductImage' &&
            !file.mimetype.startsWith('image/')
        ) {
            validationError(
                'documentTypes',
                'Product image must be an image file'
            );
        }

        return {
            file,
            type: types[index],
        };
    });
}

module.exports = {
    validateCreateProduct,
    validateUpdateProduct,
    validateWarranty,
    validateDocuments,
};
