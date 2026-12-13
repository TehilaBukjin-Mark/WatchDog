const multer = require('multer');
const { AppError } = require('../utils/AppError');

const {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE,
    ALLOWED_MIME_TYPES,
} = require('../constants/product.constants');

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
                    'A product can contain up to 5 documents'
                );

            case 'LIMIT_UNEXPECTED_FILE':
                if (error.field === 'files') {
                    return new AppError(
                        400,
                        'MAX_FILES_EXCEEDED',
                        'A product can contain up to 5 documents'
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