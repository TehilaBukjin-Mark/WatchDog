import axios from 'axios';
import { TOKEN_STORAGE_KEY } from '../constants/auth.constants.js';

const DEFAULT_TIMEOUT_MS = 15000;

const apiClient = axios.create({
    baseURL:
        import.meta.env.VITE_API_BASE_URL ||
        'http://localhost:5000/api/v1',
    // default timeout; individual requests can override via config.timeout
    timeout: DEFAULT_TIMEOUT_MS
});

// attach bearer token from shared storage key when available
apiClient.interceptors.request.use((config) => {
    const token = localStorage.getItem(TOKEN_STORAGE_KEY);

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});

// unwrap response data and normalize errors while preserving http status
apiClient.interceptors.response.use(
    (response) => response.data,

    (error) => {
        const status = error.response?.status ?? null;

        if (error.response?.data?.success === false) {
            return Promise.reject({
                ...error.response.data,
                status
            });
        }

        const isTimeout = error.code === 'ECONNABORTED';

        const normalizedError = {
            success: false,
            status,
            error: {
                code: isTimeout
                    ? 'REQUEST_TIMEOUT'
                    : error.response
                        ? 'REQUEST_ERROR'
                        : 'NETWORK_ERROR',
                message: isTimeout
                    ? 'Request timed out. Please try again.'
                    : error.message || 'Something went wrong',
                details: []
            }
        };

        return Promise.reject(normalizedError);
    }
);

export default apiClient;