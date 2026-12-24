import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    LANGUAGE_STORAGE_KEY, normalizeLanguage, getStoredLanguage,
    getRequestLanguage, rememberLanguage, createLanguageSyncGuard,
    preserveAccountLanguage, saveAccountLanguage
} from '../../src/i18n/languagePreference.js';

test('uses English for missing/invalid preferences and persists a supported language', () => {
    const storage = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        value: {
            getItem: key => storage.get(key) ?? null,
            setItem: (key, value) => storage.set(key, value)
        }
    });
    assert.equal(getStoredLanguage(), 'en');
    storage.set(LANGUAGE_STORAGE_KEY, 'he');
    assert.equal(getRequestLanguage(), 'he');
    storage.set(LANGUAGE_STORAGE_KEY, 'fr');
    assert.equal(getStoredLanguage(), 'en');
    assert.equal(normalizeLanguage(['he']), 'en');
    assert.equal(rememberLanguage('he'), 'he');
    assert.equal(storage.get(LANGUAGE_STORAGE_KEY), 'he');
    assert.equal(getRequestLanguage(), 'he');

    // The current in-memory locale still drives requests if storage fails.
    Object.defineProperty(globalThis, 'localStorage', {
        configurable: true,
        get() { throw new Error('storage disabled'); }
    });
    assert.equal(rememberLanguage('en'), 'en');
    assert.equal(getRequestLanguage(), 'en');
});

test('saves only the account language and accepts both supported profile envelopes', async () => {
    const payloads = [];
    assert.equal(await saveAccountLanguage('he', async payload => {
        payloads.push(payload);
        return { data: { _id: 'user', preferredLanguage: 'he' } };
    }), 'he');
    assert.deepEqual(payloads, [{ preferredLanguage: 'he' }]);
    assert.equal(await saveAccountLanguage('en', async () => ({
        data: { user: { preferredLanguage: 'en' } }
    })), 'en');
});

test('rejects unsupported languages, failed saves and unconfirmed responses', async () => {
    await assert.rejects(saveAccountLanguage('fr', async () => assert.fail()), /Unsupported/);
    await assert.rejects(saveAccountLanguage('he', async () => {
        throw new Error('network failure');
    }), /network failure/);
    await assert.rejects(saveAccountLanguage('he', async () => ({
        data: { preferredLanguage: 'en' }
    })), /did not confirm/);
    await assert.rejects(saveAccountLanguage('he', async () => ({
        data: { preferredLanguage: null }
    })), /did not confirm/);
});

test('ignores stale hydration responses and serializes concurrent language updates', () => {
    const guard = createLanguageSyncGuard();
    const beforeSave = guard.snapshot();
    assert.equal(guard.canHydrate(beforeSave), true);
    const operation = guard.beginSave();
    assert.equal(guard.beginSave(), null);
    const duringSave = guard.snapshot();
    assert.equal(guard.canHydrate(beforeSave), false);
    assert.equal(guard.canHydrate(duringSave), false);
    assert.equal(guard.isCurrentSave(operation), true);
    assert.equal(guard.finishSave(operation), true);
    assert.equal(guard.canHydrate(duringSave), false);
    assert.equal(guard.canHydrate(guard.snapshot()), true);
});

test('logout or a new session invalidates older saves and profile responses', () => {
    const guard = createLanguageSyncGuard();
    const snapshot = guard.snapshot();
    const oldSave = guard.beginSave();
    guard.resetSession();
    const newSave = guard.beginSave();
    assert.equal(guard.sameSession(snapshot), false);
    assert.equal(guard.isCurrentSave(oldSave), false);
    assert.equal(guard.finishSave(oldSave), false);
    assert.equal(guard.isCurrentSave(newSave), true);
    assert.equal(guard.finishSave(newSave), true);
});

test('ordinary profile updates cannot overwrite a newer language choice', () => {
    const partial = { name: 'New Name', preferredLanguage: 'en', emailNotificationsEnabled: false };
    assert.deepEqual(preserveAccountLanguage(partial), {
        name: 'New Name', emailNotificationsEnabled: false
    });
    assert.equal(partial.preferredLanguage, 'en');
});
