import React, { useState } from 'react';
import { Bell, UserCircle } from 'lucide-react';
import { NavLink, Route, Routes } from 'react-router-dom'; 

import Header from './components/common/Header';
import Navigation from './components/common/Navigation';
import StickyAdd from './components/common/StickyAdd';
import Modal from './components/common/Modal';

import ProtectedRoute from './components/auth/ProtectedRoute.jsx';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage.jsx';
import ResetPasswordPage from './pages/auth/ResetPasswordPage.jsx';
import VerifyEmailChangePage from './pages/auth/VerifyEmailChangePage.jsx';
import ProfilePage from './pages/profile/ProfilePage.jsx';

export default function App() {
    const [modalTitle, setModalTitle] = useState(null);

    return (
        <div dir="ltr">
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

            <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/forgot-password" element={<ForgotPasswordPage />} />
                <Route path="/reset-password" element={<ResetPasswordPage />} />
                <Route path="/verify-email-change" element={<VerifyEmailChangePage />} />
                <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
            </Routes>


            <StickyAdd
                onAddSubscription={() =>
                    setModalTitle('Add Subscription')
                }
                onAddProduct={() =>
                    setModalTitle('Add Product')
                }
            />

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