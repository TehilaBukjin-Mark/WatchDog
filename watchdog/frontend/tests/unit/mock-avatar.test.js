import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { TOKEN_STORAGE_KEY } from '../../src/constants/auth.constants.js';

test('Mock profile supports avatar selection and preserves account details', async () => {
    const dom = new JSDOM('', { url: 'http://localhost' });

    globalThis.window = dom.window;
    globalThis.localStorage = dom.window.localStorage;
    globalThis.sessionStorage = dom.window.sessionStorage;

    try {
        const module = await import('../../src/mocks/mockClient.js');
        const client = module.default ?? module.mockClient;

        const login = await client.request({
            method: 'POST',
            url: '/auth/login',
            data: {
                email: 'avatar-test@example.com',
                password: 'WatchDogTest!2026',
            },
        });

        localStorage.setItem(TOKEN_STORAGE_KEY, login.data.token);

        const getProfile = async () => {
            const result = await client.request({
                method: 'GET',
                url: '/users/me',
            });

            return result.data.user ?? result.data;
        };

        const initial = await getProfile();
        assert.equal(initial.avatarId, 'original');

        for (const avatarId of ['blue', 'scarf', 'corgi', 'shepherd', 'poodle', 'original', 'blue']) {
            const result = await client.patch('/users/me', { avatarId });
            const updated = result.data.user ?? result.data;

            assert.equal(updated.avatarId, avatarId);
            assert.equal((await getProfile()).avatarId, avatarId);
            assert.equal(updated.email, initial.email);
            assert.equal(updated.name, initial.name);
        }

        for (const avatarId of [null, '', 123, {}, [], 'unknown', ' blue ']) {
            await assert.rejects(
                client.patch('/users/me', { avatarId }),
                err => (err.response?.status ?? err.status) === 400
            );

            assert.equal((await getProfile()).avatarId, 'blue');
        }

        await client.patch('/users/me', { name: 'Updated User' });

        const updated = await getProfile();
        assert.equal(updated.name, 'Updated User');
        assert.equal(updated.avatarId, 'blue');
    } finally {
        dom.window.close();
    }
});
