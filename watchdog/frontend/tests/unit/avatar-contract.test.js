import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

import {
    AVATAR_IDS,
    DEFAULT_AVATAR_ID,
    isValidAvatarId,
} from '../../src/constants/avatar-ids.constants.js';

const require = createRequire(import.meta.url);

const backend = require(
    '../../../backend/src/constants/avatars.constants.js'
);

describe('Avatar contract', () => {
    it('uses identical avatar IDs on frontend and backend', () => {
        assert.deepEqual(AVATAR_IDS, backend.AVATAR_IDS);
    });

    it('uses an identical and valid default avatar', () => {
        assert.equal(
            DEFAULT_AVATAR_ID,
            backend.DEFAULT_AVATAR_ID
        );

        assert.ok(AVATAR_IDS.includes(DEFAULT_AVATAR_ID));
    });

    it('does not contain duplicate IDs', () => {
        assert.equal(new Set(AVATAR_IDS).size, AVATAR_IDS.length);
    });

    it('accepts all supported avatars', () => {
        for (const id of AVATAR_IDS) {
            assert.equal(isValidAvatarId(id), true);
        }
    });

    it('provides a localized name for every supported avatar in both languages', () => {
        for (const lang of ['en', 'he']) {
            const messages = JSON.parse(readFileSync(new URL(
                '../../src/i18n/locales/' + lang + '.json', import.meta.url), 'utf8'));
            const names = messages.avatar.names;
            assert.deepEqual(Object.keys(names).sort(), [...AVATAR_IDS].sort());
            for (const id of AVATAR_IDS) {
                assert.ok(typeof names[id] === 'string' && names[id].trim());
                if (lang === 'he') assert.match(names[id], /[\u0590-\u05FF]/u);
            }
        }
    });

    it('rejects invalid avatar IDs', () => {
        for (const id of [
            undefined, null, '', 123, {}, [],
            'unknown', ' blue ', 'BLUE',
        ]) {
            assert.equal(isValidAvatarId(id), false);
        }
    });
});
