// The inline script in index.html reads the same key before the first paint.
export const THEME_STORAGE_KEY = 'watchdog.theme';

export const normalizeTheme = (theme) => (theme === 'dark' ? 'dark' : 'light');

export function getCurrentTheme() {
    return normalizeTheme(globalThis.document?.documentElement.dataset.theme);
}

export function applyTheme(theme) {
    const next = normalizeTheme(theme);
    const root = document.documentElement;

    // Everything changes at once: elements with a transition would lag behind
    root.classList.add('is-changing-theme');
    root.dataset.theme = next;
    void root.offsetWidth;
    root.classList.remove('is-changing-theme');

    try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
        // The choice still holds until the page is reloaded.
    }
    return next;
}
