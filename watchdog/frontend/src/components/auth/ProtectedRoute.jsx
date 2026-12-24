import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import EntrySplash from '../common/EntrySplash.jsx';
import Loading from '../common/Loading.jsx';
import useAuth from '../../hooks/useAuth.js';

const MAIN_PAGE_PATHS = ['/', '/subscriptions'];
const SPLASH_SHOWN_KEY = 'watchdog_splash_shown';

export default function ProtectedRoute({ children }) {
    const { isAuthenticated, isInitializing } = useAuth();
    const location = useLocation();
    // The dog greets once per visit, when entering through the main page
    const [showsSplash] = useState(() =>
        MAIN_PAGE_PATHS.includes(location.pathname) &&
        !sessionStorage.getItem(SPLASH_SHOWN_KEY)
    );

    useEffect(() => {
        // Not before signing in, so that the first real entry still shows it
        if (showsSplash && isAuthenticated) {
            sessionStorage.setItem(SPLASH_SHOWN_KEY, 'true');
        }
    }, [showsSplash, isAuthenticated]);

    if (!isInitializing && !isAuthenticated) {
        // preserve target route so user returns here after login
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    if (!showsSplash) {
        return isInitializing ? <Loading message="Checking session..." /> : children;
    }

    // The page loads behind the dog, which leaves when it is ready
    return (
        <>
            {!isInitializing && children}
            <EntrySplash isReady={!isInitializing} />
        </>
    );
}