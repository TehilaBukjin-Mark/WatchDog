import test from 'node:test';
import assert from 'node:assert/strict';
import {
    shouldRefreshAfterMutationError
} from '../../src/utils/api-error.utils.js';

for (const status of [404, 409, 500, 502, 503, 504, 599]) {
    test(`Refreshes after HTTP ${status}`, () => {
        assert.equal(
            shouldRefreshAfterMutationError({ status }),
            true
        );
    });
}

for (const status of [400, 401, 403, 422, 429, 600]) {
    test(`Does not refresh after HTTP ${status}`, () => {
        assert.equal(
            shouldRefreshAfterMutationError({ status }),
            false
        );
    });
}

for (const code of ['NETWORK_ERROR', 'REQUEST_TIMEOUT']) {
    test(`Refreshes after ${code}`, () => {
        assert.equal(
            shouldRefreshAfterMutationError({
                status: null,
                error: { code }
            }),
            true
        );
    });
}

test('Supports top-level transport error codes', () => {
    assert.equal(
        shouldRefreshAfterMutationError({ code: 'NETWORK_ERROR' }),
        true
    );
});

test('Does not refresh after a validation error', () => {
    assert.equal(
        shouldRefreshAfterMutationError({
            error: { code: 'VALIDATION_ERROR' }
        }),
        false
    );
});

test('Handles missing and malformed errors safely', () => {
    for (const error of [null, undefined, {}, 'error']) {
        assert.equal(
            shouldRefreshAfterMutationError(error),
            false
        );
    }
});
