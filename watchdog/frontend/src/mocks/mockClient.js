import { TOKEN_STORAGE_KEY } from '../constants/auth.constants.js';
import {
    mockSubscriptionsResponse,
    mockProductsResponse,
    mockNotificationsResponse,
    mockUserResponse,
    mockAuthDefaults
} from './mockData.js';

const mockResponses = {
    '/subscriptions': mockSubscriptionsResponse,
    '/products': mockProductsResponse,
    '/notifications': mockNotificationsResponse,
    '/users/me': mockUserResponse
};

// in-memory auth/profile state for local dev testing
let currentUser = structuredClone(mockUserResponse.data.user);
let currentPassword = mockAuthDefaults.password;
let registeredEmails = new Set(mockAuthDefaults.existingEmails);

// optional scenario overrides keyed by "METHOD /path"
const scenarioOverrides = new Map();

const normalizeEmail = (email) => (
    typeof email === 'string' ? email.toLowerCase().trim() : ''
);

const createMockError = (status, code, message, details = []) => ({
    success: false,
    status,
    error: {
        code,
        message,
        details
    }
});

const delay = (ms = 500) => new Promise((resolve) => {
    setTimeout(resolve, ms);
});

const requireAuth = () => {
    if (!localStorage.getItem(TOKEN_STORAGE_KEY)) {
        throw createMockError(401, 'UNAUTHORIZED', 'Authentication required');
    }
};

// check per-request or global scenario override before running default mock logic
const runScenarioIfConfigured = (method, url, config = {}) => {
    const scenario = config.mockScenario || scenarioOverrides.get(`${method} ${url}`);
    if (!scenario) {
        return null;
    }

    if (scenario.type === 'error') {
        throw createMockError(
            scenario.status ?? 500,
            scenario.code || 'INTERNAL_SERVER_ERROR',
            scenario.message || 'Simulated mock error',
            scenario.details || []
        );
    }

    if (scenario.type === 'network_error') {
        throw createMockError(null, 'NETWORK_ERROR', scenario.message || 'Network Error');
    }

    if (scenario.type === 'success' && scenario.response) {
        return structuredClone(scenario.response);
    }

    return null;
};

// handles POST / PUT / PATCH / DELETE mock endpoints according to the api contract
const handleMutationRequest = async (method, url, data = null, config = {}) => {
    await delay(config.delayMs);

    const overrideResponse = runScenarioIfConfigured(method, url, config);
    if (overrideResponse) {
        return overrideResponse;
    }

    if (method === 'POST' && url === '/auth/register') {
        const name = (data?.name || '').trim();
        const email = normalizeEmail(data?.email);
        const password = data?.password || '';

        if (!name || !email || password.length < 8) {
            throw createMockError(400, 'VALIDATION_ERROR', 'Please provide a valid name, email, and password (min 8 characters)');
        }
        if (registeredEmails.has(email)) {
            throw createMockError(409, 'EMAIL_ALREADY_EXISTS', 'An account with this email already exists');
        }

        registeredEmails.add(email);
        currentPassword = password;
        currentUser = {
            _id: '674f1a2b3c4d5e6f7a8b9c01',
            name,
            email,
            emailNotificationsEnabled: true,
            pendingEmail: null,
            createdAt: new Date().toISOString()
        };

        return {
            success: true,
            message: 'Registration completed successfully',
            data: {
                token: mockAuthDefaults.jwtToken,
                user: structuredClone(currentUser)
            }
        };
    }

    if (method === 'POST' && url === '/auth/login') {
        const email = normalizeEmail(data?.email);
        const password = data?.password || '';

        if (!email || !password) {
            throw createMockError(400, 'VALIDATION_ERROR', 'Email and password are required');
        }
        if (email !== currentUser.email || password !== currentPassword) {
            throw createMockError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
        }

        return {
            success: true,
            message: 'Logged in successfully',
            data: {
                token: mockAuthDefaults.jwtToken,
                user: structuredClone(currentUser)
            }
        };
    }

    if (method === 'POST' && url === '/auth/forgot-password') {
        if (!normalizeEmail(data?.email)) {
            throw createMockError(400, 'VALIDATION_ERROR', 'Email is required');
        }

        // generic response to avoid revealing registered emails
        return {
            success: true,
            message: 'If this email exists in our system, a password reset link has been sent'
        };
    }

    if (method === 'POST' && url === '/auth/reset-password') {
        const token = (data?.token || '').trim();
        const newPassword = data?.newPassword || '';

        if (!token || token !== mockAuthDefaults.validResetToken) {
            throw createMockError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Reset token is invalid or has expired');
        }
        if (newPassword.length < 8) {
            throw createMockError(400, 'VALIDATION_ERROR', 'New password must be at least 8 characters');
        }

        currentPassword = newPassword;

        return {
            success: true,
            message: 'Password has been reset successfully'
        };
    }

    if (method === 'PATCH' && url === '/users/me') {
        requireAuth();

        if (data?.name !== undefined) {
            const trimmedName = String(data.name).trim();
            if (!trimmedName) {
                throw createMockError(400, 'VALIDATION_ERROR', 'Name cannot be empty');
            }
            currentUser.name = trimmedName;
        }
        if (typeof data?.emailNotificationsEnabled === 'boolean') {
            currentUser.emailNotificationsEnabled = data.emailNotificationsEnabled;
        }

        return {
            success: true,
            message: 'Profile updated successfully',
            data: {
                user: structuredClone(currentUser)
            }
        };
    }

    if (method === 'PATCH' && url === '/users/me/password') {
        requireAuth();

        const oldPassword = data?.currentPassword || '';
        const newPassword = data?.newPassword || '';

        if (!oldPassword || !newPassword) {
            throw createMockError(400, 'VALIDATION_ERROR', 'Current and new passwords are required');
        }
        if (oldPassword !== currentPassword) {
            throw createMockError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
        }
        if (newPassword.length < 8) {
            throw createMockError(400, 'VALIDATION_ERROR', 'New password must be at least 8 characters');
        }

        currentPassword = newPassword;

        return {
            success: true,
            message: 'Password updated successfully'
        };
    }

    if (method === 'POST' && url === '/users/me/email-change') {
        requireAuth();

        const newEmail = normalizeEmail(data?.newEmail);
        const password = data?.currentPassword || '';

        if (!newEmail || !password) {
            throw createMockError(400, 'VALIDATION_ERROR', 'New email and current password are required');
        }
        if (password !== currentPassword) {
            throw createMockError(401, 'INVALID_CREDENTIALS', 'Current password is incorrect');
        }
        if (registeredEmails.has(newEmail)) {
            throw createMockError(409, 'EMAIL_ALREADY_EXISTS', 'This email address is already in use');
        }

        currentUser.pendingEmail = newEmail;

        return {
            success: true,
            message: 'Verification email sent to the new address',
            data: {
                pendingEmail: newEmail
            }
        };
    }

    if (method === 'POST' && url === '/users/verify-email-change') {
        const token = (data?.token || '').trim();

        if (!token || token !== mockAuthDefaults.validEmailVerifyToken || !currentUser.pendingEmail) {
            throw createMockError(400, 'INVALID_OR_EXPIRED_TOKEN', 'Verification token is invalid or has expired');
        }

        registeredEmails.delete(currentUser.email);
        currentUser.email = currentUser.pendingEmail;
        registeredEmails.add(currentUser.email);
        currentUser.pendingEmail = null;

        return {
            success: true,
            message: 'Email verified and updated successfully',
            data: {
                email: currentUser.email
            }
        };
    }

    throw createMockError(404, 'RESOURCE_NOT_FOUND', `Mock endpoint not found: ${method} ${url}`);
};

const mockClient = {
    async get(url, config = {}) {
        await new Promise((resolve) => {
            setTimeout(resolve, config.delayMs ?? 500);
        });

        // check per-request or global scenario override before running default mock logic
        const overrideResponse = runScenarioIfConfigured('GET', url, config);
        if (overrideResponse) {
            return overrideResponse;
        }

        // return the updated user from memory + token check
        if (url === '/users/me') {
            requireAuth();
            return {
                success: true,
                data: {
                    user: structuredClone(currentUser)
                }
            };
        }

        if (!Object.hasOwn(mockResponses, url)) {
            throw {
                success: false,
                status: 404,
                error: {
                    code: 'RESOURCE_NOT_FOUND',
                    message: 'Mock endpoint not found',
                    details: []
                }
            };
        }

        return structuredClone(mockResponses[url]);
    },

    post(url, data, config) {
        return handleMutationRequest('POST', url, data, config);
    },

    put(url, data, config) {
        return handleMutationRequest('PUT', url, data, config);
    },

    patch(url, data, config) {
        return handleMutationRequest('PATCH', url, data, config);
    },

    delete(url, config) {
        return handleMutationRequest('DELETE', url, null, config);
    },

    // helper methods to configure mock scenarios during development and testing
    setScenario(method, url, scenario) {
        scenarioOverrides.set(`${method.toUpperCase()} ${url}`, scenario);
    },

    clearScenarios() {
        scenarioOverrides.clear();
    },

    resetState() {
        currentUser = structuredClone(mockUserResponse.data.user);
        currentPassword = mockAuthDefaults.password;
        registeredEmails = new Set(mockAuthDefaults.existingEmails);
        scenarioOverrides.clear();
    }
};

// expose scenario helpers in dev console for manual qa testing
if (import.meta.env?.DEV && typeof window !== 'undefined') {
        window.__WATCHDOG_MOCK__ = {
        setScenario: mockClient.setScenario,
        clearScenarios: mockClient.clearScenarios,
        resetState: mockClient.resetState
    };
}

export default mockClient;