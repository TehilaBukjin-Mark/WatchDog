
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bell, User } from 'lucide-react';
import Header from '../common/Header';
import Navigation from '../common/Navigation';
import StickyAdd from '../common/StickyAdd';
import Button from '../common/Button';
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
        <div className="app-layout">
            <Header navigation={<Navigation />}>
                <Link
                    to="/notifications"
                    className="header-icon"
                    aria-label="Notifications"
                >
                    <Bell size={20} />
                    {notificationsCount > 0 && (
                        <span>{notificationsCount}</span>
                    )}
                </Link>

                <Link to="/profile" className="header-profile">
                    <User size={20} />
                    {user?.name || 'Profile'}
                </Link>

                <Button variant="secondary" onClick={logout}>
                    Logout
                </Button>
            </Header>

            <StickyAdd
                onAddSubscription={() => navigate("/subscriptions?add=1")}
                onAddProduct={() => navigate("/products?add=1")}
            />

            <main className="page-container">
                {children}
            </main>
        </div>
    );
}
