import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import apiClient from '../../src/api/apiClient.js';
import { TOKEN_STORAGE_KEY } from '../../src/constants/auth.constants.js';
import {
    rememberLanguage, saveAccountLanguage
} from '../../src/i18n/languagePreference.js';

test('real HTTP requests carry the active language and the JWT without changing API payloads', async () => {
    const storage = new Map([[TOKEN_STORAGE_KEY, 'language-test-token']]);
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value)
        }
    });

    const requests = [];
    const server = http.createServer(async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        requests.push({
            path: req.url,
            method: req.method,
            language: req.headers['accept-language'],
            auth: req.headers.authorization,
            body: body ? JSON.parse(body) : undefined
        });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({
            success: true,
            data: { preferredLanguage: body ? JSON.parse(body).preferredLanguage : 'he' }
        }));
    });

    const originalBase = apiClient.defaults.baseURL;
    try {
        await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
        apiClient.defaults.baseURL = `http://127.0.0.1:${server.address().port}/api/v1`;
        rememberLanguage('en');
        await apiClient.get('/users/me');
        await saveAccountLanguage('he', payload => apiClient.patch('/users/me', payload));
        rememberLanguage('he');
        await apiClient.get('/notifications');

        assert.deepEqual(requests, [
            { path: '/api/v1/users/me', method: 'GET', language: 'en', auth: 'Bearer language-test-token', body: undefined },
            { path: '/api/v1/users/me', method: 'PATCH', language: 'en', auth: 'Bearer language-test-token', body: { preferredLanguage: 'he' } },
            { path: '/api/v1/notifications', method: 'GET', language: 'he', auth: 'Bearer language-test-token', body: undefined }
        ]);
    } finally {
        apiClient.defaults.baseURL = originalBase;
        if (server.listening) await new Promise(resolve => server.close(resolve));
    }
});
