import { useTranslation } from 'react-i18next';
import useLogoutRedirect from '../../hooks/useLogoutRedirect.js';

import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import DashboardHeader from '../common/DashboardHeader';
import FloatingNavigation from '../common/FloatingNavigation';
import '../../styles/dashboard.css';
import '../../styles/page-shell.css';
import { useAuth } from '../../context/AuthContext';
import usePageData from '../../context/PageDataContext.jsx';
import { listNotifications } from '../../api/notifications.api';
import { countUnreadNotifications } from '../../utils/notifications.utils.js';

export default function AppLayout({ children }) {
    const { user } = useAuth();
    const { i18n } = useTranslation();
    const language = i18n.resolvedLanguage;
    const handleLogout = useLogoutRedirect();
    const location = useLocation();
    const navigate = useNavigate();
    const { write: savePageData } = usePageData();
    const [notificationsUnreadCount, setNotificationsUnreadCount] = useState(0);

    useEffect(() => {
        let active = true;
        let latestRequestId = 0;

        async function fetchNotificationsCount() {
            const requestId = ++latestRequestId;

            try {
                const res = await listNotifications();

                if (active && requestId === latestRequestId) {
                    const notifications = res?.data?.notifications ?? [];
                    const unreadCount = res?.meta?.unreadCount ??
                        countUnreadNotifications(notifications);

                    savePageData('notifications', { language, items: notifications });
                    setNotificationsUnreadCount(unreadCount);
                }
            } catch {
                // Keep the layout available if notifications fail.
            }
        }

        function handleCountUpdate(event) {
            if (typeof event?.detail?.unreadCount === 'number') {
                latestRequestId += 1;
                setNotificationsUnreadCount(event.detail.unreadCount);
            } else {
                fetchNotificationsCount();
            }
        }

        fetchNotificationsCount();

        window.addEventListener(
            'watchdog:notifications-updated',
            handleCountUpdate
        );

        return () => {
            active = false;
            window.removeEventListener(
                'watchdog:notifications-updated',
                handleCountUpdate
            );
        };
    }, [location.pathname, savePageData, language]);

    return (
        <div className="app-layout dashboard-shell">
            <DashboardHeader
                user={user}
                onLogout={handleLogout}
            />

            <main className="page-container">
                {children}
            </main>

            <FloatingNavigation
                notificationsUnreadCount={notificationsUnreadCount}
                onAddSubscription={() => navigate('/subscriptions?add=1')}
                onAddProduct={() => navigate('/products?add=1')}
            />
        </div>
    );
}
