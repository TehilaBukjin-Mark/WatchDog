import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import '../vite-env-loader.js';

globalThis.__VITE_ENV__.VITE_BRANDFETCH_CLIENT_ID = 'test-client-id';

const {
    createBrandIcon,
    getBrandDomain,
    getBrandLogoUrl,
    searchBrands,
    isBrandfetchEnabled
} = await import('../../src/api/brandfetch.api.js');

describe('Brandfetch API - Unit Tests (Issue 6.3)', () => {

    it('creates a brand icon identifier', () => {
        assert.equal(
            createBrandIcon('netflix.com'),
            'brandfetch:netflix.com'
        );
    });

    it('normalizes domain casing and whitespace', () => {
        assert.equal(
            createBrandIcon('  Netflix.COM  '),
            'brandfetch:netflix.com'
        );
    });

    it('rejects invalid domains', () => {
        for (const domain of [
            null, '', 'invalid',
            'https://netflix.com',
            'netflix.com/path',
            '-invalid.com'
        ]) {
            assert.equal(createBrandIcon(domain), null);
        }
    });

    it('extracts the domain from a brand icon', () => {
        assert.equal(
            getBrandDomain('brandfetch:spotify.com'),
            'spotify.com'
        );
    });

    it('rejects legacy icons', () => {
        assert.equal(getBrandDomain('netflix'), null);
        assert.equal(getBrandDomain('spotify'), null);
        assert.equal(getBrandDomain(null), null);
    });

    it('rejects malformed brand identifiers', () => {
        assert.equal(
            getBrandDomain('brandfetch:invalid'),
            null
        );
    });

    it('generates a valid logo URL', () => {
        assert.equal(
            getBrandLogoUrl('netflix.com'),
            'https://cdn.brandfetch.io/domain/netflix.com/w/128/h/128/fallback/404/icon?c=test-client-id'
        );
    });

    it('returns no logo URL for an invalid domain', () => {
        assert.equal(getBrandLogoUrl('invalid'), null);
        assert.equal(getBrandLogoUrl(null), null);
    });

    it('does not search for queries shorter than two characters', async (t) => {
        const fetchMock = t.mock.method(
            globalThis,
            'fetch',
            async () => {
                throw new Error('Unexpected request');
            }
        );

        assert.deepEqual(await searchBrands('a'), []);
        assert.deepEqual(await searchBrands(' '), []);
        assert.equal(fetchMock.mock.callCount(), 0);
    });

    it('returns normalized brand search results', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => ({
            ok: true,
            json: async () => [
                { name: ' Netflix ', domain: 'Netflix.COM' },
                { name: 'Invalid', domain: 'invalid' },
                { name: '', domain: 'example.com' }
            ]
        }));

        assert.deepEqual(await searchBrands('Netflix'), [
            { name: 'Netflix', domain: 'netflix.com' }
        ]);
    });

    it('encodes Hebrew queries and forwards the abort signal', async (t) => {
        const controller = new AbortController();

        const fetchMock = t.mock.method(
            globalThis,
            'fetch',
            async () => ({
                ok: true,
                json: async () => []
            })
        );

        const query = '\u05D1\u05D6\u05E7';

        await searchBrands(query, {
            signal: controller.signal
        });

        const [url, options] =
            fetchMock.mock.calls[0].arguments;

        assert.ok(url.includes(encodeURIComponent(query)));
        assert.ok(url.includes('c=test-client-id'));
        assert.equal(options.signal, controller.signal);
    });

    it('handles unexpected response formats', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => ({
            ok: true,
            json: async () => ({ unexpected: true })
        }));

        assert.deepEqual(await searchBrands('Netflix'), []);
    });

    it('rejects HTTP errors including rate limits', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => ({
            ok: false,
            status: 429
        }));

        await assert.rejects(
            () => searchBrands('Netflix'),
            /429/
        );
    });

    it('propagates network errors', async (t) => {
        t.mock.method(globalThis, 'fetch', async () => {
            throw new Error('Network unavailable');
        });

        await assert.rejects(
            () => searchBrands('Netflix'),
            /Network unavailable/
        );
    });

    it('disables external requests without a Client ID', async (t) => {
        assert.equal(isBrandfetchEnabled, true);

        const previousId =
            globalThis.__VITE_ENV__.VITE_BRANDFETCH_CLIENT_ID;

        try {
            globalThis.__VITE_ENV__.VITE_BRANDFETCH_CLIENT_ID = '';

            const disabledApi = await import(
                '../../src/api/brandfetch.api.js?disabled'
            );

            const fetchMock = t.mock.method(
                globalThis,
                'fetch',
                async () => {
                    throw new Error('Unexpected request');
                }
            );

            assert.equal(disabledApi.isBrandfetchEnabled, false);
            assert.equal(disabledApi.getBrandLogoUrl('netflix.com'), null);
            assert.deepEqual(
                await disabledApi.searchBrands('Netflix'),
                []
            );
            assert.equal(fetchMock.mock.callCount(), 0);
        } finally {
            globalThis.__VITE_ENV__.VITE_BRANDFETCH_CLIENT_ID =
                previousId;
        }
    });
});
