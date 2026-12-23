import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { isNameReplaced } from '../../src/utils/subscriptions.utils.js';

describe('isNameReplaced', () => {
    it('treats additions and small fixes as the same name', () => {
        for (const next of ['Netflix Family', 'My Netflix', 'Netflx', 'NETFLIX', 'Netfli']) {
            assert.equal(isNameReplaced('Netflix', next), false, next);
        }
    });

    it('treats an empty or different name as a new one', () => {
        for (const next of ['', '   ', 'N', 'Nike', 'Gym', 'נטפליקס']) {
            assert.equal(isNameReplaced('Netflix', next), true, next);
        }
    });

    it('does not treat a first name as a replacement', () => {
        assert.equal(isNameReplaced('', 'Netflix'), false);
    });
});
