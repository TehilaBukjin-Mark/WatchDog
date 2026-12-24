import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import ProtectedRoute from './components/auth/ProtectedRoute';
import AppLayout from './components/layout/AppLayout';
import { PageDataProvider } from './context/PageDataContext.jsx';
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
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailChangePage />} />
            <Route path="/verify-email-change" element={<VerifyEmailChangePage />} />

            <Route
                element={
                    <ProtectedRoute>
                        <PageDataProvider>
                            <AppLayout>
                                <Outlet />
                            </AppLayout>
                        </PageDataProvider>
                    </ProtectedRoute>
                }
            >
                <Route index element={<Navigate to="/subscriptions" replace />} />
                <Route path="/subscriptions" element={<SubscriptionsPage />} />
                <Route path="/products" element={<ProductsPage />} />
                <Route path="/notifications" element={<NotificationsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
            </Route>

            <Route path="*" element={<Navigate to="/subscriptions" replace />} />
        </Routes>
    );
}