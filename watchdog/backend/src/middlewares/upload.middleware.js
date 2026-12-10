
const multer = require('multer');

const MAX_FILES = 5;
const MAX_FILE_SIZE = 5 * 1024 * 1024;

const ALLOWED_MIME_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf'
];

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        files: MAX_FILES,
        fileSize: MAX_FILE_SIZE + 1
    },

    fileFilter: (req, file, cb) => {
        if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
            const error = new Error('Unsupported file type');
            error.statusCode = 400;
            error.code = 'INVALID_FILE_TYPE';

            return cb(error);
        }

        cb(null, true);
    }
}).array('files', MAX_FILES);

function uploadMiddleware(req, res, next) {
    upload(req, res, (err) => {
        if (!err) {
            return next();
        }

        if (err instanceof multer.MulterError) {
            err.statusCode = 400;

            if (err.code === 'LIMIT_FILE_SIZE') {
                err.code = 'FILE_TOO_LARGE';
                err.message = 'גודל הקובץ חורג מהמותר';
            } else if (err.code === 'LIMIT_FILE_COUNT') {
                err.code = 'MAX_FILES_EXCEEDED';
                err.message = 'ניתן להעלות עד 5 קבצים';
            } else if (
                err.code === 'LIMIT_UNEXPECTED_FILE' &&
                err.field === 'files'
            ) {
                err.code = 'MAX_FILES_EXCEEDED';
                err.message = 'ניתן להעלות עד 5 קבצים';
            } else {
                err.code = 'VALIDATION_ERROR';
                err.message = 'בקשת העלאת קבצים אינה תקינה';
            }
        }

        next(err);
    });
}

module.exports = {
    uploadMiddleware
};
