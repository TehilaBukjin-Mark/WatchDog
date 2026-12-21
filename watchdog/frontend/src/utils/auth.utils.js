const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MIN_PASSWORD_LENGTH = 8;
export const MIN_NAME_LENGTH = 2;
export const MAX_NAME_LENGTH = 100;

export function isValidName(name) {
    if (typeof name !== 'string') {
        return false;
    }

    const length = Array.from(name.trim()).length;

    return length >= MIN_NAME_LENGTH && length <= MAX_NAME_LENGTH;
}

// basic client-side email check (server still enforces full validation)
export const isValidEmail = (email) => {
    if (typeof email !== 'string') {
        return false;
    }
    return EMAIL_REGEX.test(email.trim());
};

export { getApiErrorMessage } from './api-error.utils.js';

const DEFAULT_REDIRECT_PATH = '/subscriptions';

const ALLOWED_REDIRECT_PATHS = new Set([
    '/subscriptions',
    '/products',
    '/notifications',
    '/profile'
]);

export function getSafeRedirectPath(from) {
    if (!ALLOWED_REDIRECT_PATHS.has(from?.pathname)) {
        return DEFAULT_REDIRECT_PATH;
    }

    const search =
        typeof from.search === 'string' && from.search.startsWith('?')
            ? from.search
            : '';

    const hash =
        typeof from.hash === 'string' && from.hash.startsWith('#')
            ? from.hash
            : '';

    return `${from.pathname}${search}${hash}`;
}
