import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import Loading from '../common/Loading.jsx';
import useAuth from '../../hooks/useAuth.js';

export default function ProtectedRoute({ children }) {
    const { isAuthenticated, isInitializing } = useAuth();
    const location = useLocation();

    if (isInitializing) {
        return <Loading message="Checking session..." />;
    }

    if (!isAuthenticated) {
        // preserve target route so user returns here after login
        return <Navigate to="/login" state={{ from: location }} replace />;
    }

    return children;
}