const multer = require('multer');
const { AppError } = require('../utils/AppError');

const {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE,
    ALLOWED_MIME_TYPES,
} = require('../constants/product.constants');

const MAX_FILES_MESSAGE =
    `A product can contain up to ${MAX_PRODUCT_DOCUMENTS} documents`;

const MALFORMED_MULTIPART_ERRORS = new Set([
    'Multipart: Boundary not found',
    'Multipart: Malformed part header',
    'Malformed part header',
    'Unexpected end of form',
    'Unexpected end of file',
]);

function normalizeFileName(fileName) {
    if (!fileName || !/[^\x00-\x7F]/.test(fileName)) {
        return fileName;
    }

    if ([...fileName].some(char => char.codePointAt(0) > 255)) {
        return fileName;
    }

    try {
        const decoded = new TextDecoder('utf-8', {
            fatal: true,
            ignoreBOM: true,
        }).decode(Buffer.from(fileName, 'latin1'));

        return decoded;
    } catch {
        return fileName;
    }
}

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        files: MAX_PRODUCT_DOCUMENTS,
        fileSize: MAX_FILE_SIZE + 1,
    },

    fileFilter: (req, file, cb) => {
        if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            return cb(new AppError(
                400,
                'INVALID_FILE_TYPE',
                'Unsupported file type'
            ));
        }

        file.originalname = normalizeFileName(file.originalname);

        return cb(null, true);
    },
}).array('files', MAX_PRODUCT_DOCUMENTS);

function normalizeUploadError(error) {
    if (error instanceof AppError) {
        return error;
    }

    if (error instanceof multer.MulterError) {
        switch (error.code) {
            case 'LIMIT_FILE_SIZE':
                return new AppError(
                    400,
                    'FILE_TOO_LARGE',
                    'File size exceeds the allowed limit'
                );

            case 'LIMIT_FILE_COUNT':
                return new AppError(
                    400,
                    'MAX_FILES_EXCEEDED',
                    MAX_FILES_MESSAGE
                );

            case 'LIMIT_UNEXPECTED_FILE':
                if (error.field === 'files') {
                    return new AppError(
                        400,
                        'MAX_FILES_EXCEEDED',
                        MAX_FILES_MESSAGE
                    );
                }

                return new AppError(
                    400,
                    'VALIDATION_ERROR',
                    'Unexpected file field'
                );

            default:
                return new AppError(
                    400,
                    'VALIDATION_ERROR',
                    'Invalid file upload'
                );
        }
    }

    // Malformed multipart requests are client errors.
    if (MALFORMED_MULTIPART_ERRORS.has(error.message)) {
        return new AppError(
            400,
            'VALIDATION_ERROR',
            'Malformed multipart request'
        );
    }

    console.error('Upload processing failed:', error);

    return new AppError(
        500,
        'INTERNAL_SERVER_ERROR',
        'Failed to process file upload'
    );
}

function uploadMiddleware(req, res, next) {
    upload(req, res, (error) => {
        if (error) {
            return next(normalizeUploadError(error));
        }

        return next();
    });
}

module.exports = {
    uploadMiddleware,
};