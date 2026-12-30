const path = require('path');
const dotenv = require('dotenv');

// load .env from watchdog root folder
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });

// validate jwt secret in production
if (process.env.NODE_ENV === 'production' && (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'dev_secret_change_me'))
{
    throw new Error('A secure JWT_SECRET is required in production');
}
const parsedRate = Number(process.env.USD_TO_ILS_RATE);

const storageDriver = process.env.STORAGE_DRIVER || 'local';

// Validate storage driver
if (!['local', 'cloudinary'].includes(storageDriver)) {
    throw new Error('Invalid STORAGE_DRIVER');
}

// Validate Cloudinary configuration
if (storageDriver === 'cloudinary') {
    if (
        !process.env.CLOUDINARY_CLOUD_NAME ||
        !process.env.CLOUDINARY_API_KEY ||
        !process.env.CLOUDINARY_API_SECRET
    ) {
        throw new Error('Missing Cloudinary configuration');
    }
}


const schedulerMode = process.env.SCHEDULER_MODE || 'internal';
const schedulerSecret = process.env.SCHEDULER_SECRET || '';

if (!['internal', 'external'].includes(schedulerMode)) {
    throw new Error('Invalid SCHEDULER_MODE');
}

if (
    schedulerMode === 'external' &&
    (schedulerSecret.length < 32 || /\s/.test(schedulerSecret))
) {
    throw new Error('A secure SCHEDULER_SECRET is required in external mode');
}

module.exports = {
nodeEnv: process.env.NODE_ENV || 'development',
port: Number(process.env.PORT) || 5000,
clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/watchdog',
jwtSecret: process.env.JWT_SECRET || 'dev_secret_change_me',
jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
googleClientId: (process.env.GOOGLE_CLIENT_ID || '').trim(),
usdToIlsRate: Number.isFinite(parsedRate) && parsedRate > 0 ? parsedRate : 3.65,
storageDriver,
localStoragePath: path.resolve(
    process.env.LOCAL_STORAGE_PATH ||
    path.join(__dirname, '../../uploads')
),
cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
schedulerMode,
schedulerSecret,
// Email configuration
emailProvider: process.env.EMAIL_PROVIDER || 'nodemailer',
gmailClientId: process.env.GMAIL_CLIENT_ID || '',
gmailClientSecret: process.env.GMAIL_CLIENT_SECRET || '',
gmailRefreshToken: process.env.GMAIL_REFRESH_TOKEN || '',
gmailSenderEmail: process.env.GMAIL_SENDER_EMAIL || '',
smtpHost: process.env.SMTP_HOST || '',
smtpPort: Number(process.env.SMTP_PORT || 587),
smtpUser: process.env.SMTP_USER || '',
smtpPass: process.env.SMTP_PASS || '',
emailFrom: process.env.EMAIL_FROM || 'noreply@watchdog.app',
};
