const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const MIN_PASSWORD_LENGTH = 8;

// basic client-side email check (server still enforces full validation)
export const isValidEmail = (email) => {
    if (typeof email !== 'string') {
        return false;
    }
    return EMAIL_REGEX.test(email.trim());
};

// extract user-facing message from normalized api error envelope
export const getApiErrorMessage = (err, fallback = 'Something went wrong. Please try again.') => {
    if (!err) {
        return fallback;
    }

    const details = err?.error?.details;
    if (Array.isArray(details) && details.length > 0 && details[0]?.message) {
        return details[0].message;
    }

    if (err?.error?.message) {
        return err.error.message;
    }

    if (err?.message) {
        return err.message;
    }

    return fallback;
};