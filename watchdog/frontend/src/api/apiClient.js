import axios from 'axios';
import { getRequestLanguage } from '../i18n/languagePreference.js';
import {
    TOKEN_STORAGE_KEY,
    AUTH_SESSION_EXPIRED_EVENT
} from '../constants/auth.constants.js';

const DEFAULT_TIMEOUT_MS = 60000;
const SESSION_ERROR_CODES = new Set(['TOKEN_EXPIRED', 'UNAUTHORIZED']);

const apiClient = axios.create({
    baseURL:
        import.meta.env?.VITE_API_BASE_URL || 'http://localhost:5000/api/v1',
    timeout: DEFAULT_TIMEOUT_MS
});

apiClient.interceptors.request.use((config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);
    config.headers['Accept-Language'] = getRequestLanguage();

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});

async function readErrorBody(data) {
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
        try {
            return JSON.parse(await data.text());
        } catch {
            return null;
        }
    }

    return data;
}

function handleSessionError(error, status, code) {
    if (status !== 401 || !SESSION_ERROR_CODES.has(code)) {
        return;
    }

    const currentToken = localStorage.getItem(TOKEN_STORAGE_KEY);
    const requestAuthorization = error.config?.headers?.Authorization;

    // Ignore stale responses belonging to a previous session.
    if (!currentToken || requestAuthorization !== `Bearer ${currentToken}`) {
        return;
    }

    localStorage.removeItem(TOKEN_STORAGE_KEY);

    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(AUTH_SESSION_EXPIRED_EVENT));
    }
}

apiClient.interceptors.response.use(
    (response) => response.data,

    async (error) => {
        const status = error.response?.status ?? null;
        const body = await readErrorBody(error.response?.data);

        if (body?.success === false && body.error?.code) {
            handleSessionError(error, status, body.error.code);

            return Promise.reject({
                ...body,
                status
            });
        }

        const isTimeout =
            error.code === 'ECONNABORTED' || error.code === 'ETIMEDOUT';

        return Promise.reject({
            success: false,
            status,
            // Only unstructured HTTP failures get this flag. Keep the raw
            // diagnostic and the original API error envelope intact.
            ...(error.response && !isTimeout ? { isRawHttpError: true } : {}),
            error: {
                code: isTimeout
                    ? 'REQUEST_TIMEOUT'
                    : error.response
                        ? 'REQUEST_ERROR'
                        : 'NETWORK_ERROR',
                message: isTimeout
                    ? 'Request timed out. Please try again.'
                    : error.message || 'Something went wrong. Please try again.',
                details: []
            }
        });
    }
);

export default apiClient;
