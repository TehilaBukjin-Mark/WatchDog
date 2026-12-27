const TRANSPORT_ERROR_MESSAGES = Object.freeze({
    NETWORK_ERROR: 'Unable to connect to the server. Please try again.',
    REQUEST_TIMEOUT: 'Request timed out. Please try again.',
    TOKEN_EXPIRED: 'Your session has expired. Please log in again.',
    UNAUTHORIZED: 'Please log in again to continue.',
    INTERNAL_SERVER_ERROR: 'Something went wrong on the server. Please try again.'
});

const API_ERROR_MESSAGES = Object.freeze({
    VALIDATION_ERROR: 'Please check your input and try again.',
    INVALID_CREDENTIALS: 'The provided credentials are incorrect.',
    INVALID_OR_EXPIRED_TOKEN: 'This link is invalid or has expired.',
    EMAIL_ALREADY_EXISTS: 'This email address is already registered.',
    RESOURCE_NOT_FOUND: 'The requested resource was not found.',
    FORBIDDEN: 'You do not have permission to perform this action.',
    CONFLICT: 'The resource has changed. Please refresh and try again.',
    BUSINESS_RULE_VIOLATION: 'This action is not allowed in the current state.',
    NOT_SUBSCRIPTION_OWNER: 'Only the subscription owner can perform this action.',
    NOT_PARTICIPANT: 'You are not an eligible participant in this subscription.',
    SELF_INVITATION_NOT_ALLOWED: 'You cannot invite yourself.',
    PARTICIPANT_ALREADY_EXISTS: 'This participant is already in the subscription.',
    OWNER_CANNOT_LEAVE: 'The owner cannot leave their own subscription.',
    WARRANTY_REQUIRED: 'Warranty information is required.',
    INVALID_FILE_TYPE: 'Unsupported or invalid file type.',
    FILE_TOO_LARGE: 'The file exceeds the allowed size limit.',
    MAX_FILES_EXCEEDED: 'The maximum number of documents has been exceeded.'
});

const HTTP_ERROR_MESSAGES = Object.freeze({
    400: 'Please check your input and try again.',
    401: 'Authentication failed.',
    403: 'You do not have permission to perform this action.',
    404: 'The requested resource was not found.',
    409: 'The resource has changed. Please refresh and try again.',
    422: 'The requested action could not be completed.',
    500: 'Something went wrong on the server. Please try again.'
});

function isUsableMessage(message) {
    return typeof message === 'string' &&
        message.trim().length > 0;
}

function getMappedMessage(messages, key) {
    return Object.hasOwn(messages, key) ? messages[key] : undefined;
}

export function getApiErrorMessage(
    err,
    fallback = 'Something went wrong. Please try again.',
    overrides = {},
    { preferServerMessage = false } = {}
) {
    const code = err?.error?.code ?? err?.code;

    const overrideMessage = getMappedMessage(overrides, code);

    if (overrideMessage && !preferServerMessage) {
        return overrideMessage;
    }

    const transportMessage = getMappedMessage(
        TRANSPORT_ERROR_MESSAGES,
        code
    );

    if (transportMessage) {
        return transportMessage;
    }

    // REQUEST_ERROR can represent a real localized server response, or a
    // technical HTTP error synthesized by apiClient (e.g. a proxy 502).
    // Do not expose raw HTTP diagnostics as user-facing messages.
    if (code === 'REQUEST_ERROR') {
        const status = err?.status;
        if (status >= 500 && status < 600) {
            return TRANSPORT_ERROR_MESSAGES.INTERNAL_SERVER_ERROR;
        }
        if (err?.isRawHttpError === true) {
            return overrideMessage ?? getMappedMessage(HTTP_ERROR_MESSAGES, status) ?? fallback;
        }
    }

    const details = err?.error?.details;

    if (Array.isArray(details)) {
        const detail = details.find(
            (item) => isUsableMessage(item?.message)
        );

        if (detail) {
            return detail.message.trim();
        }
    }

    if (isUsableMessage(err?.error?.message)) {
        return err.error.message.trim();
    }

    if (overrideMessage) {
        return overrideMessage;
    }

    const mappedMessage = getMappedMessage(API_ERROR_MESSAGES, code);

    if (mappedMessage) {
        return mappedMessage;
    }

    const statusMessage = getMappedMessage(
        HTTP_ERROR_MESSAGES,
        err?.status
    );

    if (statusMessage) {
        return statusMessage;
    }

    if (isUsableMessage(err?.message)) {
        return err.message.trim();
    }

    return fallback;
}

export function shouldRefreshAfterMutationError(error) {
    const status = error?.status;
    const code = error?.error?.code ?? error?.code;

    return (
        status === 404 ||
        status === 409 ||
        (status >= 500 && status < 600) ||
        code === 'NETWORK_ERROR' ||
        code === 'REQUEST_TIMEOUT'
    );
}
