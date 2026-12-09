import axios from 'axios';

const apiClient = axios.create({
    baseURL:
        import.meta.env.VITE_API_BASE_URL ||
        'http://localhost:5000/api/v1',

        timeout: 20000
});

// Request interceptor
apiClient.interceptors.request.use((config) => {
    const token = localStorage.getItem('watchdog_token');

    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }

    return config;
});

// Response interceptor
apiClient.interceptors.response.use(
    (response) => response.data,

    (error) => {
        const normalizedError =
            error.response?.data?.success === false
                ? error.response.data
                : {
                    success: false,
                    error: {
                        code: error.response
                            ? 'REQUEST_ERROR'
                            : 'NETWORK_ERROR',
                        message: error.message ||
                            'Something went wrong',
                        details: []
                    }
                };

        return Promise.reject(normalizedError);
    }
);

export default apiClient;
