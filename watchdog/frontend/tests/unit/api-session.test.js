import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import apiClient from '../../src/api/apiClient.js';
import {
    TOKEN_STORAGE_KEY,
    AUTH_SESSION_EXPIRED_EVENT
} from '../../src/constants/auth.constants.js';

const storage = new Map();

Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => storage.set(key, String(value)),
        removeItem: (key) => storage.delete(key),
        clear: () => storage.clear()
    }
});

const events = [];

Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
        dispatchEvent: (event) => events.push(event.type)
    }
});

const { fulfilled, rejected } =
    apiClient.interceptors.response.handlers[0];

function createApiError(code, status = 401, token = 'current-token') {
    return {
        config: {
            headers: {
                Authorization: `Bearer ${token}`
            }
        },
        response: {
            status,
            data: {
                success: false,
                error: {
                    code,
                    message: 'Test API error',
                    details: []
                }
            }
        }
    };
}

describe('API session and error handling', () => {
    beforeEach(() => {
        storage.clear();
        events.length = 0;
        localStorage.setItem(TOKEN_STORAGE_KEY, 'current-token');
    });

    it('clears the session when the current token expires', async () => {
        await assert.rejects(
            () => rejected(createApiError('TOKEN_EXPIRED')),
            (err) => err.status === 401 &&
                err.error.code === 'TOKEN_EXPIRED'
        );

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), null);
        assert.deepEqual(events, [AUTH_SESSION_EXPIRED_EVENT]);
    });

    it('clears the session when the current token is unauthorized', async () => {
        await assert.rejects(
            () => rejected(createApiError('UNAUTHORIZED'))
        );

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), null);
        assert.deepEqual(events, [AUTH_SESSION_EXPIRED_EVENT]);
    });

    it('preserves the session when credentials are incorrect', async () => {
        await assert.rejects(
            () => rejected(createApiError('INVALID_CREDENTIALS'))
        );

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), 'current-token');
        assert.deepEqual(events, []);
    });

    it('ignores authentication errors from a previous token', async () => {
        await assert.rejects(
            () => rejected(createApiError('TOKEN_EXPIRED', 401, 'old-token'))
        );

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), 'current-token');
        assert.deepEqual(events, []);
    });

    it('does not invalidate the session for forbidden requests', async () => {
        await assert.rejects(
            () => rejected(createApiError('FORBIDDEN', 403))
        );

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), 'current-token');
        assert.deepEqual(events, []);
    });

    it('does not invalidate the session for requests without a token', async () => {
        const error = createApiError('UNAUTHORIZED');
        delete error.config;

        await assert.rejects(() => rejected(error));

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), 'current-token');
        assert.deepEqual(events, []);
    });

    it('dispatches only one expiration event for repeated failures', async () => {
        await assert.rejects(
            () => rejected(createApiError('TOKEN_EXPIRED'))
        );

        await assert.rejects(
            () => rejected(createApiError('TOKEN_EXPIRED'))
        );

        assert.deepEqual(events, [AUTH_SESSION_EXPIRED_EVENT]);
    });

    it('preserves successful binary responses', () => {
        const blob = new Blob(['file content']);

        assert.equal(fulfilled({ data: blob }), blob);
    });

    it('extracts the original error envelope from a Blob', async () => {
        const error = createApiError('RESOURCE_NOT_FOUND', 404);
        const envelope = error.response.data;

        error.response.data = new Blob(
            [JSON.stringify(envelope)],
            { type: 'application/json' }
        );

        await assert.rejects(
            () => rejected(error),
            (err) => {
                assert.deepEqual(err, { ...envelope, status: 404 });
                return true;
            }
        );
    });

    it('handles expired tokens in binary download requests', async () => {
        const error = createApiError('TOKEN_EXPIRED');

        error.response.data = new Blob(
            [JSON.stringify(error.response.data)],
            { type: 'application/json' }
        );

        await assert.rejects(() => rejected(error));

        assert.equal(localStorage.getItem(TOKEN_STORAGE_KEY), null);
        assert.deepEqual(events, [AUTH_SESSION_EXPIRED_EVENT]);
    });

    it('normalizes non-JSON Blob errors without crashing', async () => {
        await assert.rejects(
            () => rejected({
                response: {
                    status: 502,
                    data: new Blob(['Bad Gateway'])
                },
                message: 'Bad Gateway'
            }),
            (err) => err.status === 502 &&
                err.error.code === 'REQUEST_ERROR'
        );
    });

    it('normalizes ETIMEDOUT errors', async () => {
        await assert.rejects(
            () => rejected({ code: 'ETIMEDOUT' }),
            (err) => err.status === null &&
                err.error.code === 'REQUEST_TIMEOUT'
        );
    });
});
