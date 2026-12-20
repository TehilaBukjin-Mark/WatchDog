import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getSafeRedirectPath } from '../../src/utils/auth.utils.js';

describe('Safe authentication redirect', () => {
    const protectedPaths = [
        '/subscriptions',
        '/products',
        '/notifications',
        '/profile'
    ];

    for (const pathname of protectedPaths) {
        it(`allows redirect to ${pathname}`, () => {
            assert.equal(
                getSafeRedirectPath({ pathname }),
                pathname
            );
        });
    }

    it('preserves query parameters', () => {
        assert.equal(
            getSafeRedirectPath({
                pathname: '/products',
                search: '?productId=123'
            }),
            '/products?productId=123'
        );
    });

    it('preserves query parameters and hash', () => {
        assert.equal(
            getSafeRedirectPath({
                pathname: '/subscriptions',
                search: '?subscriptionId=123',
                hash: '#details'
            }),
            '/subscriptions?subscriptionId=123#details'
        );
    });

    const invalidTargets = [
        undefined,
        null,
        {},
        { pathname: '/' },
        { pathname: '/login' },
        { pathname: '/register' },
        { pathname: '/unknown' },
        { pathname: 'https://example.com' },
        { pathname: '//example.com' },
        { pathname: '/\\example.com' },
        { pathname: '/products/../login' },
        { pathname: '/%2Fexample.com' }
    ];

    invalidTargets.forEach((target, index) => {
        it(`rejects invalid redirect target ${index + 1}`, () => {
            assert.equal(
                getSafeRedirectPath(target),
                '/subscriptions'
            );
        });
    });

    it('ignores malformed query parameters and hash', () => {
        assert.equal(
            getSafeRedirectPath({
                pathname: '/products',
                search: 'invalid',
                hash: 'invalid'
            }),
            '/products'
        );
    });

    it('ignores non-string query parameters and hash', () => {
        assert.equal(
            getSafeRedirectPath({
                pathname: '/profile',
                search: 123,
                hash: {}
            }),
            '/profile'
        );
    });
});
