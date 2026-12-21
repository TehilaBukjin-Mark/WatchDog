import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    isValidName,
    MIN_NAME_LENGTH,
    MAX_NAME_LENGTH
} from '../../src/utils/auth.utils.js';

describe('Full name validation', () => {
    it('matches backend name length requirements', () => {
        assert.equal(MIN_NAME_LENGTH, 2);
        assert.equal(MAX_NAME_LENGTH, 100);
    });

    it('accepts a valid full name', () => {
        assert.equal(isValidName('John Smith'), true);
    });

    it('accepts the minimum allowed length', () => {
        assert.equal(isValidName('AB'), true);
    });

    it('accepts the maximum allowed length', () => {
        assert.equal(isValidName('A'.repeat(100)), true);
    });

    it('rejects names below the minimum length', () => {
        assert.equal(isValidName('A'), false);
    });

    it('rejects names above the maximum length', () => {
        assert.equal(isValidName('A'.repeat(101)), false);
    });

    it('rejects empty names', () => {
        assert.equal(isValidName(''), false);
    });

    it('rejects whitespace-only names', () => {
        assert.equal(isValidName('   '), false);
    });

    it('trims surrounding whitespace before validation', () => {
        assert.equal(isValidName('  AB  '), true);
        assert.equal(isValidName('  A  '), false);
    });

    it('rejects non-string values', () => {
        for (const value of [null, undefined, 123, {}, []]) {
            assert.equal(isValidName(value), false);
        }
    });

    it('supports Unicode names', () => {
        assert.equal(isValidName('\u05D9\u05E2\u05DC'), true);
    });

    it('counts Unicode code points instead of UTF-16 units', () => {
        assert.equal(isValidName('\u{1F600}'), false);
        assert.equal(isValidName('\u{1F600}A'), true);
    });
});
