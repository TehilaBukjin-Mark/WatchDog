// Shared by i18next and the HTTP client without initializing React or i18next.
export const SUPPORTED_LANGUAGES = Object.freeze(['en', 'he']);
export const DEFAULT_LANGUAGE = 'en';
export const LANGUAGE_STORAGE_KEY = 'watchdog.language';

export const isSupportedLanguage = (language) => SUPPORTED_LANGUAGES.includes(language);
export const normalizeLanguage = (language) =>
    isSupportedLanguage(language) ? language : DEFAULT_LANGUAGE;

let activeLanguage;

export function getStoredLanguage() {
    try {
        return normalizeLanguage(localStorage.getItem(LANGUAGE_STORAGE_KEY));
    } catch {
        return DEFAULT_LANGUAGE;
    }
}

export function getRequestLanguage() {
    return activeLanguage ?? getStoredLanguage();
}

export function rememberLanguage(language) {
    activeLanguage = normalizeLanguage(language);
    try {
        localStorage.setItem(LANGUAGE_STORAGE_KEY, activeLanguage);
    } catch {
        // Requests still use the current language if storage is unavailable.
    }
    return activeLanguage;
}

// A profile response begun before/during a language mutation must not undo it.
// Session replacement also invalidates pending responses, even for reused tokens.
export function createLanguageSyncGuard() {
    let session = 0;
    let revision = 0;
    let pending = null;
    return {
        snapshot: () => ({ session, revision }),
        sameSession: (snapshot) => snapshot.session === session,
        canHydrate: (snapshot) =>
            snapshot.session === session &&
            snapshot.revision === revision && pending === null,
        resetSession() {
            session += 1;
            revision += 1;
            pending = null;
        },
        beginSave() {
            if (pending) return null;
            revision += 1;
            pending = { session, revision };
            return pending;
        },
        isCurrentSave: (operation) => operation !== null && pending === operation,
        finishSave(operation) {
            if (operation === null || pending !== operation) return false;
            pending = null;
            revision += 1;
            return true;
        }
    };
}

export function getProfileUser(response) {
    return response?.data?.user ?? response?.data ?? null;
}

// The server's success response must confirm the exact preference.
// Do not merge stale, unrelated profile fields into the current user.
export async function saveAccountLanguage(language, updateProfile) {
    if (!isSupportedLanguage(language)) throw new Error('Unsupported language');
    return saveAccountPreference(
        'preferredLanguage', language, updateProfile, 'language'
    );
}

export async function saveAccountPreference(field, value, updateProfile, label) {
    const response = await updateProfile({ [field]: value });

    if (getProfileUser(response)?.[field] !== value) {
        throw new Error('Server did not confirm the preferred ' + label);
    }

    return value;
}

export function preserveAccountLanguage(partialUser) {
    const { preferredLanguage: _ignored, ...otherFields } = partialUser ?? {};
    return otherFields;
}
