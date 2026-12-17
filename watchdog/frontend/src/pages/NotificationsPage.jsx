import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Bell,
    Trash2,
    CreditCard,
    ShieldAlert,
    Mail,
    AlertTriangle,
    RefreshCw,
    ArrowLeft,
    CheckCircle2,
} from 'lucide-react';
import PageHeader from '../components/common/PageHeader';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import StatusBadge from '../components/common/StatusBadge';
import Toast from '../components/common/Toast';
import {
    listNotifications,
    deleteNotification,
    deleteAllNotifications,
} from '../api/notifications.api';
import { formatRelativeNotificationTime } from '../utils/products.utils';

function getNotificationMeta(notification) {
    const isProduct = notification?.relatedEntityType === 'Product' ||
        String(notification?.type || '').includes('WARRANTY');

    if (isProduct) {
        return {
            category: 'Product',
            badgeLabel: 'Products & Warranties',
            badgeVariant: 'warning',
            icon: ShieldAlert,
            iconBg: 'bg-amber-50 text-amber-600',
        };
    }

    return {
        category: 'Subscription',
        badgeLabel: 'Subscriptions & Billing',
        badgeVariant: 'info',
        icon: CreditCard,
        iconBg: 'bg-blue-50 text-blue-600',
    };
}

export default function NotificationsPage() {
    const navigate = useNavigate();

    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState('ALL'); // 'ALL' | 'Subscription' | 'Product'

    const [deletingId, setDeletingId] = useState(null);
    const [confirmClearAll, setConfirmClearAll] = useState(false);
    const [clearingAll, setClearingAll] = useState(false);
    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = 'success') => {
        setToast({ id: Date.now(), message, type });
    }, []);

    const broadcastNotificationsCount = (count) => {
        window.dispatchEvent(
            new CustomEvent('watchdog:notifications-updated', { detail: { count } })
        );
    };

    const fetchNotifications = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const response = await listNotifications();
            const items = response?.data?.notifications || [];
            setNotifications(items);
            broadcastNotificationsCount(items.length);
        } catch (err) {
            setError(err?.error?.message || 'Failed to load notifications');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        fetchNotifications();
    }, [fetchNotifications]);

    const visibleNotifications = useMemo(() => {
        if (filter === 'ALL') return notifications;
        return notifications.filter((item) => getNotificationMeta(item).category === filter);
    }, [notifications, filter]);

    const handleDeleteOne = async (notificationId) => {
        setDeletingId(notificationId);
        try {
            await deleteNotification(notificationId);
            setNotifications((prev) => {
                const next = prev.filter((item) => item._id !== notificationId);
                broadcastNotificationsCount(next.length);
                return next;
            });
            showToast('Notification deleted');
        } catch (err) {
            showToast(err?.error?.message || 'Failed to delete notification', 'error');
        } finally {
            setDeletingId(null);
        }
    };

    const handleClearAll = async () => {
        setClearingAll(true);
        try {
            await deleteAllNotifications();
            setNotifications([]);
            broadcastNotificationsCount(0);
            setConfirmClearAll(false);
            showToast('All notifications deleted successfully');
        } catch (err) {
            showToast(err?.error?.message || 'Failed to clear notifications', 'error');
        } finally {
            setClearingAll(false);
        }
    };

    const handleNavigateToEntity = (notification) => {
        const meta = getNotificationMeta(notification);
        if (meta.category === 'Product') {
            const target = notification.relatedEntityId
                ? `/products?productId=${notification.relatedEntityId}`
                : '/products';
            navigate(target);
            return;
        }
        const target = notification.relatedEntityId
            ? `/subscriptions?subscriptionId=${encodeURIComponent(notification.relatedEntityId)}`
            : '/subscriptions';
        navigate(target);
    };

    return (
        <>
            {toast && (
                <Toast
                    key={toast.id}
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast(null)}
                />
            )}

            <div className="wd-notifications-page">
                <PageHeader
                    title="Notifications"
                    subtitle="Stay updated on subscription renewals, trial endings, and warranty expirations."
                    actions={
                        notifications.length > 0 && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setConfirmClearAll(true)}
                            >
                                <Trash2 className="h-4 w-4 ml-1.5 text-red-500" />
                                Clear All ({notifications.length})
                            </Button>
                        )
                    }
                />

                {/* Filter Bar */}
                {notifications.length > 0 && (
                    <div className="flex items-center justify-between">
                        <div className="wd-notification-tabs">
                            {[
                                { key: 'ALL', label: `All (${notifications.length})` },
                                { key: 'Subscription', label: 'Subscriptions & Billing' },
                                { key: 'Product', label: 'Products & Warranties' },
                            ].map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    onClick={() => setFilter(tab.key)}
                                    className={`rounded-lg px-3.5 py-1.5 font-medium transition-colors ${
                                        filter === tab.key
                                            ? 'bg-blue-600 text-white'
                                            : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                {/* Content */}
                {loading ? (
                    <div className="wd-notification-list">
                        {[1, 2, 3].map((n) => (
                            <Card key={n} className="wd-notification-loading">
                                <div className="wd-notification-loading-icon" />
                                <div className="wd-notification-loading-text">
                                    <div className="wd-notification-loading-line" />
                                    <div className="wd-notification-loading-line wd-notification-loading-wide" />
                                </div>
                            </Card>
                        ))}
                    </div>
                ) : error ? (
                    <Card className="wd-notification-empty">
                        <div className="wd-notification-empty-icon wd-notification-error">
                            <AlertTriangle className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                            <h3 className="text-base font-bold text-slate-900">Failed to load notifications</h3>
                            <p className="text-sm text-slate-500">{error}</p>
                        </div>
                        <Button variant="secondary" onClick={fetchNotifications}>
                            <RefreshCw className="h-4 w-4 ml-1.5" />
                            Try Again
                        </Button>
                    </Card>
                ) : notifications.length === 0 ? (
                    <Card className="wd-notification-empty">
                        <div className="wd-notification-empty-icon wd-notification-success">
                            <CheckCircle2 className="h-7 w-7" />
                        </div>
                        <div className="max-w-md mx-auto space-y-1.5">
                            <h3 className="text-lg font-bold text-slate-900">No new notifications</h3>
                            <p className="text-sm text-slate-500">
                                You are all caught up! We will notify you about upcoming subscription charges and warranty expirations
                                right here (and by email if enabled).
                            </p>
                        </div>
                    </Card>
                ) : visibleNotifications.length === 0 ? (
                    <Card className="wd-notification-empty">
                        <Bell className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-600">
                            No notifications in this category.
                        </p>
                        <Button variant="secondary" size="sm" onClick={() => setFilter('ALL')}>
                            View All Notifications
                        </Button>
                    </Card>
                ) : (
                    <div className="wd-notification-list">
                        {visibleNotifications.map((notification) => {
                            const meta = getNotificationMeta(notification);
                            const IconComponent = meta.icon;

                            return (
                                <Card
                                    key={notification._id}
                                    className="wd-notification-card"
                                >
                                    <div className="wd-notification-main">
                                        <div
                                            className={`wd-notification-icon ${meta.iconBg}`}
                                        >
                                            <IconComponent className="h-5 w-5" />
                                        </div>

                                        <div className="wd-notification-info">
                                            <div className="wd-notification-title">
                                                <h3 className="text-sm font-bold text-slate-900">
                                                    {notification.title}
                                                </h3>
                                                <StatusBadge variant={meta.badgeVariant}>
                                                    {meta.badgeLabel}
                                                </StatusBadge>
                                                {notification.emailSent && (
                                                    <span
                                                        className="wd-notification-email"
                                                        title="This notification was also sent to your email"
                                                    >
                                                        <Mail className="h-3 w-3 text-slate-500" />
                                                        Sent by Email
                                                    </span>
                                                )}
                                            </div>

                                            <p className="wd-notification-message">
                                                {notification.message}
                                            </p>

                                            <p className="wd-notification-time">
                                                {formatRelativeNotificationTime(notification.createdAt)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="wd-notification-actions">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => handleNavigateToEntity(notification)}
                                        >
                                            <span>
                                                {meta.category === 'Product'
                                                    ? 'View Product'
                                                    : notification.relatedEntityId ? 'View Subscription' : 'View Subscriptions'}
                                            </span>
                                            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                                        </Button>

                                        <button
                                            type="button"
                                            onClick={() => handleDeleteOne(notification._id)}
                                            disabled={deletingId === notification._id}
                                            className="wd-notification-delete"
                                            title="Delete Notification"
                                            aria-label={`Delete Notification: ${notification.title}`}
                                        >
                                            <Trash2 className="h-4 w-4" />
                                        </button>
                                    </div>
                                </Card>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* Clear All Confirmation Modal */}
            {confirmClearAll && (
                <div
                    className="wd-notification-overlay"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="wd-notification-confirm">
                        <h3 className="text-lg font-bold text-slate-900">Clear All Notifications</h3>
                        <p className="text-sm text-slate-600">
                            Are you sure you want to permanently delete all {notifications.length} notifications?
                        </p>
                        <div className="wd-notification-confirm-actions">
                            <Button
                                variant="secondary"
                                onClick={() => setConfirmClearAll(false)}
                                disabled={clearingAll}
                            >
                                Cancel
                            </Button>
                            <Button
                                variant="danger"
                                onClick={handleClearAll}
                                disabled={clearingAll}
                            >
                                {clearingAll ? 'Clearing...' : 'Yes, Clear All'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
