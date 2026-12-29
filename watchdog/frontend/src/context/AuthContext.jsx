import {
    isSupportedCurrency,
    normalizeCurrency,
    saveAccountCurrency
} from '../i18n/currencyPreference.js';
import React, { createContext, useCallback, useEffect, useRef, useState, useContext } from 'react';
import { TOKEN_STORAGE_KEY, AUTH_SESSION_EXPIRED_EVENT } from '../constants/auth.constants.js';
import * as authApi from '../api/auth.api.js';
import * as userApi from '../api/user.api.js';
import i18n from '../i18n/index.js';
import {
    createLanguageSyncGuard, getProfileUser, getRequestLanguage,
    isSupportedLanguage, normalizeLanguage, preserveAccountLanguage, saveAccountLanguage
} from '../i18n/languagePreference.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isInitializing, setIsInitializing] = useState(true);
    const [isSavingLanguage, setIsSavingLanguage] = useState(false);
    const [isSavingCurrency, setIsSavingCurrency] = useState(false);
    const languageGuardRef = useRef(null);
    if (languageGuardRef.current === null) {
        languageGuardRef.current = createLanguageSyncGuard();
    }
    const languageGuard = languageGuardRef.current;

    const clearSessionState = useCallback(() => {
        languageGuard.resetSession();
        setIsSavingLanguage(false);
        setIsSavingCurrency(false);
        setUser(null);
    }, [languageGuard]);

    // Keep the last UI language for signed-out screens, not the session.
    const logout = useCallback(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        clearSessionState();
    }, [clearSessionState]);

    useEffect(() => {
        window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, clearSessionState);
        return () => {
            window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, clearSessionState);
        };
    }, [clearSessionState]);

    // Verify a stored token and restore the account's authoritative preference.
    const refreshUser = useCallback(async () => {
        const token = localStorage.getItem(TOKEN_STORAGE_KEY);
        if (!token) {
            setUser(null);
            return null;
        }
        const snapshot = languageGuard.snapshot();
        const isCurrentSession = () =>
            localStorage.getItem(TOKEN_STORAGE_KEY) === token &&
            languageGuard.sameSession(snapshot);

        try {
            const response = await userApi.getMe();
            const fetchedUser = getProfileUser(response);
            if (!isCurrentSession()) return null;

            if (!fetchedUser) {
                setUser(null);
                return null;
            }

            const preferredLanguage = normalizeLanguage(fetchedUser.preferredLanguage);
            if (languageGuard.canHydrate(snapshot)) {
                await i18n.changeLanguage(preferredLanguage);
            }
            if (!isCurrentSession()) return null;

            if (languageGuard.canHydrate(snapshot)) {
                const nextUser = {
                    ...fetchedUser,
                    preferredLanguage,
                    preferredCurrency: normalizeCurrency(fetchedUser.preferredCurrency)
                };
                setUser(nextUser);
                return nextUser;
            }

            // A language save started or completed while GET /me was in flight.
            setUser((prev) => prev ? {
                ...fetchedUser,
                preferredLanguage: prev.preferredLanguage,
                preferredCurrency: prev.preferredCurrency
            } : prev);
            return fetchedUser;
        } catch (err) {
            const isSessionError =
                err?.status === 401 &&
                ['TOKEN_EXPIRED', 'UNAUTHORIZED'].includes(err?.error?.code);
            if (isSessionError && isCurrentSession()) logout();
            throw err;
        }
    }, [languageGuard, logout]);

    useEffect(() => {
        let isMounted = true;
        const initAuth = async () => {
            try {
                await refreshUser();
            } catch {
                // Allow manual login if restoring a session fails.
            } finally {
                if (isMounted) setIsInitializing(false);
            }
        };
        void initAuth();
        return () => { isMounted = false; };
    }, [refreshUser]);

    const installSession = useCallback(async (response) => {
        const token = response?.data?.token;
        const account = response?.data?.user;

        languageGuard.resetSession();
        setIsSavingLanguage(false);
        setIsSavingCurrency(false);
        const snapshot = languageGuard.snapshot();

        if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
        if (account) {
            const preferredLanguage = normalizeLanguage(account.preferredLanguage);
            await i18n.changeLanguage(preferredLanguage);
            if (languageGuard.sameSession(snapshot) &&
                localStorage.getItem(TOKEN_STORAGE_KEY) === token) {
                setUser({
                    ...account,
                    preferredLanguage,
                    preferredCurrency: normalizeCurrency(account.preferredCurrency)
                });
            }
        } else {
            setUser(null);
        }
        return response;
    }, [languageGuard]);

    const login = useCallback(async (credentials) =>
        installSession(await authApi.login(credentials)), [installSession]);

    const googleLogin = useCallback(async (credential) => {
        const response = await authApi.googleLogin({ credential });
        const token = response?.data?.token;
        const loggedInUser = response?.data?.user;

        if (!token || !loggedInUser) {
            throw new Error('Invalid authentication response');
        }

        // Google and password authentication share the same language/session guard.
        return installSession(response);
    }, [installSession]);

    const register = useCallback(async (registrationData) => {
        const response = await authApi.register({
            ...registrationData,
            preferredLanguage: getRequestLanguage()
        });
        return installSession(response);
    }, [installSession]);

    const changeAccountPreference = useCallback(async ({
        field, value, save, setSaving, apply
    }) => {
        const token = localStorage.getItem(TOKEN_STORAGE_KEY);
        if (!user || !token) return;

        const operation = languageGuard.beginSave();
        if (!operation) return;

        setSaving(true);

        const isCurrent = () =>
            languageGuard.isCurrentSave(operation) &&
            localStorage.getItem(TOKEN_STORAGE_KEY) === token;

        try {
            await save(value, userApi.updateProfile);
            if (!isCurrent()) return;

            if (apply) await apply(value);

            if (isCurrent()) {
                setUser(prev => prev
                    ? { ...prev, [field]: value }
                    : prev);
            }
        } catch (err) {
            if (isCurrent()) throw err;
        } finally {
            if (languageGuard.finishSave(operation)) setSaving(false);
        }
    }, [user, languageGuard]);

    const changePreferredLanguage = useCallback(async language => {
        if (!isSupportedLanguage(language)) {
            throw new Error('Unsupported language');
        }

        if (!user || !localStorage.getItem(TOKEN_STORAGE_KEY)) {
            await i18n.changeLanguage(language);
            return;
        }

        return changeAccountPreference({
            field: 'preferredLanguage',
            value: language,
            save: saveAccountLanguage,
            setSaving: setIsSavingLanguage,
            apply: value => i18n.changeLanguage(value)
        });
    }, [user, changeAccountPreference]);

    const changePreferredCurrency = useCallback(async currency => {
        if (!isSupportedCurrency(currency)) {
            throw new Error('Unsupported currency');
        }

        return changeAccountPreference({
            field: 'preferredCurrency',
            value: currency,
            save: saveAccountCurrency,
            setSaving: setIsSavingCurrency
        });
    }, [changeAccountPreference]);

    // Other profile operations may return stale preferredLanguage values.
    // Only hydration and the dedicated language update own this field.
    const updateUserState = useCallback((partialUser) => {
        const {
            preferredCurrency: _ignoredCurrency,
            ...otherFields
        } = preserveAccountLanguage(partialUser);
        setUser((prev) => (prev ? { ...prev, ...otherFields } : prev));
    }, []);

    const value = {
        user,
        isAuthenticated: Boolean(user),
        isInitializing,
        isSavingLanguage,
        isSavingCurrency,
        login,
        googleLogin,
        register,
        logout,
        refreshUser,
        updateUserState,
        changePreferredLanguage,
        changePreferredCurrency
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}
export function useAuth() {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
}
