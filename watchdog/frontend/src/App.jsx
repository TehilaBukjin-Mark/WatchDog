import { Routes, Route, Navigate } from 'react-router-dom';
import ProtectedRoute from './components/auth/ProtectedRoute';
import LoginPage from './pages/auth/LoginPage';
import RegisterPage from './pages/auth/RegisterPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import ResetPasswordPage from './pages/auth/ResetPasswordPage';
import VerifyEmailChangePage from './pages/auth/VerifyEmailChangePage';
import ProfilePage from './pages/profile/ProfilePage';
import SubscriptionsPage from './pages/subscriptions/SubscriptionsPage';
import ProductsPage from './pages/ProductsPage';
import NotificationsPage from './pages/NotificationsPage';

export default function App() {
    return (
        <Routes>
            <Route path="/" element={<Navigate to="/subscriptions" replace />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailChangePage />} />

            <Route
                path="/subscriptions"
                element={
                    <ProtectedRoute>
                        <SubscriptionsPage />
                    </ProtectedRoute>
                }
            />
            <Route
                path="/products"
                element={
                    <ProtectedRoute>
                        <ProductsPage />
                    </ProtectedRoute>
                }
            />
            <Route
                path="/notifications"
                element={
                    <ProtectedRoute>
                        <NotificationsPage />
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

            <Route path="*" element={<Navigate to="/subscriptions" replace />} />
        </Routes>
    );
}