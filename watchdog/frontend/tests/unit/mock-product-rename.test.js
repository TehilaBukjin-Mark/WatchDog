import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { TOKEN_STORAGE_KEY } from '../../src/constants/auth.constants.js';

test('Mock document rename preserves metadata and rejects invalid names', async () => {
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
                email: 'mock-rename@example.com',
                password: 'WatchDogTest!2026'
            }
        });

        localStorage.setItem(TOKEN_STORAGE_KEY, login.data.token);

        const form = new FormData();

        form.append('name', 'Mock Rename Regression');
        form.append('purchaseDate', '2025-01-31');
        form.append('warrantyDurationValue', '12');
        form.append('warrantyDurationUnit', 'months');

        form.append("files", new Blob(
            ['%PDF-1.7 test document'],
            { type: 'application/pdf' }
        ), 'original.pdf');

        form.append('documentTypes', JSON.stringify(['Receipt']));

        const created = await client.request({
            method: 'POST',
            url: '/products',
            data: form
        });

        const product = created.data.product;
        const original = product.documents[0];

        assert.ok(original);

        const url = '/products/' + product._id + '/documents/' + original._id;

        const renamed = await client.patch(url, {
            fileName: 'updated.pdf'
        });

        assert.deepEqual(renamed.data.product.documents[0], {
            ...original,
            fileName: 'updated.pdf'
        });

        for (const fileName of ['', '../invalid.pdf', 'invalid.png']) {
            await assert.rejects(
                client.patch(url, { fileName }),
                error => (error.response?.status ?? error.status) === 400
            );
        }

        const saved = await client.request({
            method: 'GET',
            url: '/products/' + product._id
        });

        assert.equal(saved.data.product.documents[0].fileName, 'updated.pdf');
    } finally {
        dom.window.close();
    }
});
