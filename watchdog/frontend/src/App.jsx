import React, { useState } from 'react';
import { Bell, UserCircle } from 'lucide-react';
import {
    Navigate,
    NavLink,
    Route,
    Routes,
    useNavigate,
    useLocation
} from 'react-router-dom';

import Header from './components/common/Header';
import Navigation from './components/common/Navigation';
import StickyAdd from './components/common/StickyAdd';
import Modal from './components/common/Modal';

import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import useAuth from './hooks/useAuth.js';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx';
import VerifyEmailChangePage from './pages/auth/VerifyEmailChangePage.jsx';
import ProfilePage from './pages/profile/ProfilePage.jsx';
import SubscriptionsPage from './pages/subscriptions/SubscriptionsPage.jsx';

export default function App() {
    const [modalTitle, setModalTitle] = useState(null);
    const { isAuthenticated } = useAuth();
    const navigate = useNavigate();

    const { pathname } = useLocation();

    const isAuthPage = [
        '/login',
        '/register',
        '/forgot-password',
        '/reset-password',
        '/verify-email-change'
    ].includes(pathname);

    return (
        <div dir="ltr">
            {!isAuthPage && (
                <Header navigation={<Navigation />}>
                    <NavLink
                        to="/notifications"
                        className="header-icon"
                        aria-label="Notifications"
                    >
                        <Bell size={20} />
                    </NavLink>

                    <NavLink
                        to="/profile"
                        className="header-profile"
                    >
                        <UserCircle size={20} />
                        Profile
                    </NavLink>
                </Header>
            )}

            <Routes>
                <Route path="/" element={<Navigate to="/subscriptions" replace />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-email-change" element={<VerifyEmailChangePage />} />
                <Route
                    path="/subscriptions"
                    element={
                        <ProtectedRoute>
                            <SubscriptionsPage />
                        </ProtectedRoute>
                    }
                />
                <Route
                    path="/profile"
                    element={
                        <ProtectedRoute>
                            <ProfilePage />
                        </ProtectedRoute>
                    }
                />
            </Routes>

            {isAuthenticated && !isAuthPage &&(
                <StickyAdd
                    onAddSubscription={() => navigate('/subscriptions?add=1')}
                    onAddProduct={() => setModalTitle('Add Product')}
                />
            )}

            <Modal
                isOpen={modalTitle !== null}
                onClose={() => setModalTitle(null)}
                title={modalTitle}
            >
                <p>Form coming soon.</p>
            </Modal>
        </div>
    );
}