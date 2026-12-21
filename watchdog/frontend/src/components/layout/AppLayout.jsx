
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import DashboardHeader from '../common/DashboardHeader';
import FloatingNavigation from '../common/FloatingNavigation';
import '../../styles/dashboard.css';
import { useAuth } from '../../context/AuthContext';
import { listNotifications } from '../../api/notifications.api';

export default function AppLayout({ children }) {
    const { user, logout } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [notificationsCount, setNotificationsCount] = useState(0);

    useEffect(() => {
        let active = true;
        let latestRequestId = 0;

        async function fetchNotificationsCount() {
            const requestId = ++latestRequestId;

            try {
                const res = await listNotifications();

                if (active && requestId === latestRequestId) {
                    setNotificationsCount(
                        res?.meta?.totalCount ??
                        res?.data?.notifications?.length ??
                        0
                    );
                }
            } catch {
                // Keep the layout available if notifications fail.
            }
        }

        function handleCountUpdate(event) {
            if (typeof event?.detail?.count === 'number') {
                latestRequestId += 1;
                setNotificationsCount(event.detail.count);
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
    }, [location.pathname]);

    return (
        <div className="app-layout dashboard-shell">
            <DashboardHeader
                user={user}
                onLogout={logout}
            />

            <main className="page-container">
                {children}
            </main>

            <FloatingNavigation
                notificationsCount={notificationsCount}
                onAddSubscription={() => navigate('/subscriptions?add=1')}
                onAddProduct={() => navigate('/products?add=1')}
            />
        </div>
    );
}
