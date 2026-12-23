import React, { createContext, useCallback, useEffect, useState, useContext } from 'react';
import { TOKEN_STORAGE_KEY, AUTH_SESSION_EXPIRED_EVENT } from '../constants/auth.constants.js';
import * as authApi from '../api/auth.api.js';
import * as userApi from '../api/user.api.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
    const [user, setUser] = useState(null);
    const [isInitializing, setIsInitializing] = useState(true);

    // clear session state and remove jwt using the shared storage key
    const logout = useCallback(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setUser(null);
    }, []);

    // Synchronize authentication state when the API rejects the current token.
    useEffect(() => {
        const handleSessionExpired = () => {
            setUser(null);
        };

        window.addEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);

        return () => {
            window.removeEventListener(AUTH_SESSION_EXPIRED_EVENT, handleSessionExpired);
        };
    }, []);

    // fetch current user profile from server to verify an existing session
    const refreshUser = useCallback(async () => {
        const token = localStorage.getItem(TOKEN_STORAGE_KEY);
        if (!token) {
            setUser(null);
            return null;
        }

        try {
            const response = await userApi.getMe();
            const fetchedUser = response?.data?.user ?? response?.data ?? null;

            // Ignore profile responses from a previous session.
            if (localStorage.getItem(TOKEN_STORAGE_KEY) !== token) {
                return null;
            }

            setUser(fetchedUser);
            return fetchedUser;
        } catch (err) {
            // Do not invalidate a newer session or reject valid credentials.
            const isSessionError =
                err?.status === 401 &&
                ['TOKEN_EXPIRED', 'UNAUTHORIZED'].includes(err?.error?.code);

            if (isSessionError && localStorage.getItem(TOKEN_STORAGE_KEY) === token) {
                logout();
            }
            throw err;
        }
    }, [logout]);

    // hydrate auth session once on app startup
    useEffect(() => {
        let isMounted = true;

        const initAuth = async () => {
            try {
                await refreshUser();
            } catch {
                // ignore startup failure; unauthenticated users can log in manually
            } finally {
                if (isMounted) {
                    setIsInitializing(false);
                }
            }
        };

        initAuth();

        return () => {
            isMounted = false;
        };
    }, [refreshUser]);

    // store token and user only after a verified server response
    const login = useCallback(async (credentials) => {
        const response = await authApi.login(credentials);
        const token = response?.data?.token;
        const loggedInUser = response?.data?.user;

        if (token) {
            localStorage.setItem(TOKEN_STORAGE_KEY, token);
        }
        setUser(loggedInUser || null);

        return response;
    }, []);

    const googleLogin = useCallback(async (credential) => {
        const response = await authApi.googleLogin({ credential });
        const token = response?.data?.token;
        const loggedInUser = response?.data?.user;

        if (!token || !loggedInUser) {
            throw new Error('Invalid authentication response');
        }

        localStorage.setItem(TOKEN_STORAGE_KEY, token);
        setUser(loggedInUser);

        return response;
    }, []);

    const register = useCallback(async (registrationData) => {
        const response = await authApi.register(registrationData);
        const token = response?.data?.token;
        const registeredUser = response?.data?.user;

        if (token) {
            localStorage.setItem(TOKEN_STORAGE_KEY, token);
        }
        setUser(registeredUser || null);

        return response;
    }, []);

    // allows profile screens to sync local user state after confirmed server updates
    const updateUserState = useCallback((partialUser) => {
        setUser((prev) => (prev ? { ...prev, ...partialUser } : prev));
    }, []);

    const value = {
        user,
        isAuthenticated: Boolean(user),
        isInitializing,
        login,
        googleLogin,
        register,
        logout,
        refreshUser,
        updateUserState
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