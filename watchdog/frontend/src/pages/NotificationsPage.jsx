import { localizeMessage } from '../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage, shouldRefreshAfterMutationError } from '../utils/api-error.utils.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import ConfirmationModal from '../components/common/ConfirmationModal.jsx';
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
    const { t, i18n } = useTranslation();
    const language = i18n.resolvedLanguage;
    const navigate = useNavigate();
    const notificationsRequestRef = useRef(0);
    const isMountedRef = useRef(false);
    const mutationLockRef = useRef(false);
    const [isMutating, setIsMutating] = useState(false);

    const [notifications, setNotifications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState('ALL'); // 'ALL' | 'Subscription' | 'Product'

    const [confirmClearAll, setConfirmClearAll] = useState(false);
    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = 'success') => {
        setToast({ id: Date.now(), message, type });
    }, []);

    const broadcastNotificationsCount = (count) => {
        window.dispatchEvent(
            new CustomEvent('watchdog:notifications-updated', { detail: { count } })
        );
    };

    const fetchNotifications = useCallback(async ({ silent = false } = {}) => {
        if (!isMountedRef.current) return;

        const requestId = ++notificationsRequestRef.current;

        if (!silent) {
            setLoading(true);
        }

        setError('');

        try {
            const response = await listNotifications();

            if (requestId !== notificationsRequestRef.current) return;

            const items = response?.data?.notifications || [];
            setNotifications(items);
            broadcastNotificationsCount(items.length);
        } catch (err) {
            if (requestId === notificationsRequestRef.current) {
                setError(getApiErrorMessage(err, 'Failed to load notifications'));
            }
        } finally {
            if (requestId === notificationsRequestRef.current) {
                setLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        isMountedRef.current = true;
        fetchNotifications();

        return () => {
            isMountedRef.current = false;
            notificationsRequestRef.current += 1;
        };
    }, [fetchNotifications, language]);

    const visibleNotifications = useMemo(() => {
        if (filter === 'ALL') return notifications;
        return notifications.filter((item) => getNotificationMeta(item).category === filter);
    }, [notifications, filter]);

    const handleDeleteOne = async (notificationId) => {
        if (!isMountedRef.current || mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);

        try {
            await deleteNotification(notificationId);
            if (!isMountedRef.current) {
                window.dispatchEvent(
                    new CustomEvent('watchdog:notifications-updated')
                );
                return;
            }
            showToast('Notification deleted');
            await fetchNotifications({ silent: true });
        } catch (err) {
            if (!isMountedRef.current) {
                window.dispatchEvent(
                    new CustomEvent('watchdog:notifications-updated')
                );
                return;
            }

            showToast(getApiErrorMessage(err, 'Failed to delete notification'), 'error');

            if (shouldRefreshAfterMutationError(err)) {
                await fetchNotifications({ silent: true });
            }
        } finally {
            mutationLockRef.current = false;

            if (isMountedRef.current) {
                setIsMutating(false);
            }
        }
    };

    const handleClearAll = async () => {
        if (!isMountedRef.current || mutationLockRef.current) return;

        mutationLockRef.current = true;
        setIsMutating(true);

        try {
            await deleteAllNotifications();
            if (!isMountedRef.current) {
                window.dispatchEvent(
                    new CustomEvent('watchdog:notifications-updated')
                );
                return;
            }
            setConfirmClearAll(false);
            showToast('All notifications deleted successfully');
            await fetchNotifications({ silent: true });
        } catch (err) {
            if (!isMountedRef.current) {
                window.dispatchEvent(
                    new CustomEvent('watchdog:notifications-updated')
                );
                return;
            }

            showToast(getApiErrorMessage(err, 'Failed to clear notifications'), 'error');

            if (shouldRefreshAfterMutationError(err)) {
                await fetchNotifications({ silent: true });
            }
        } finally {
            mutationLockRef.current = false;

            if (isMountedRef.current) {
                setIsMutating(false);
            }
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
                    title={t("notifications.title", { defaultValue: "Notifications" })}
                    subtitle={t("notifications.subtitle", { defaultValue: "Stay updated on subscription renewals, trial endings, and warranty expirations." })}
                    actions={
                        notifications.length > 0 && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => {
                                    if (!mutationLockRef.current) {
                                        setConfirmClearAll(true);
                                    }
                                }}
                                disabled={isMutating || loading || Boolean(error)}
                            >
                                <Trash2 className="h-4 w-4 ml-1.5 text-red-500" />
                                {t("notifications.clearCount", { defaultValue: "Clear All ({{n}})", n: notifications.length })}
                            </Button>
                        )
                    }
                />

                {/* Filter Bar */}
                {notifications.length > 0 && (
                    <div className="flex items-center justify-between">
                        <div className="wd-notification-tabs">
                            {[
                                { key: 'ALL', label: t("notifications.allCount", { defaultValue: "All ({{n}})", n: notifications.length }) },
                                { key: 'Subscription', label: t("notifications.subscriptions", { defaultValue: "Subscriptions & Billing" }) },
                                { key: 'Product', label: t("notifications.products", { defaultValue: "Products & Warranties" }) },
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
                            <h3 className="text-base font-bold text-slate-900">{t("notifications.loadFailed", { defaultValue: "Failed to load notifications" })}</h3>
                            <p className="text-sm text-slate-500">{localizeMessage(error, t)}</p>
                        </div>
                        <Button variant="secondary" onClick={fetchNotifications}>
                            <RefreshCw className="h-4 w-4 ml-1.5" />
                            {t("notifications.retry", { defaultValue: "Try Again" })}
                        </Button>
                    </Card>
                ) : notifications.length === 0 ? (
                    <Card className="wd-notification-empty">
                        <div className="wd-notification-empty-icon wd-notification-success">
                            <CheckCircle2 className="h-7 w-7" />
                        </div>
                        <div className="max-w-md mx-auto space-y-1.5">
                            <h3 className="text-lg font-bold text-slate-900">{t("notifications.empty", { defaultValue: "No new notifications" })}</h3>
                            <p className="text-sm text-slate-500">
                                {t("notifications.emptyHint", { defaultValue: "You are all caught up! We will notify you about upcoming subscription charges and warranty expirations right here (and by email if enabled)." })}
                            </p>
                        </div>
                    </Card>
                ) : visibleNotifications.length === 0 ? (
                    <Card className="wd-notification-empty">
                        <Bell className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-600">
                            {t("notifications.emptyCategory", { defaultValue: "No notifications in this category." })}
                        </p>
                        <Button variant="secondary" size="sm" onClick={() => setFilter('ALL')}>
                            {t("notifications.viewAll", { defaultValue: "View All Notifications" })}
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
                                                <h3 dir="auto" className="text-sm font-bold text-slate-900">
                                                    {localizeMessage(notification.title, t)}
                                                </h3>
                                                <StatusBadge variant={meta.badgeVariant}>
                                                    {meta.category === "Product" ? t("notifications.products", { defaultValue: "Products & Warranties" }) : t("notifications.subscriptions", { defaultValue: "Subscriptions & Billing" })}
                                                </StatusBadge>
                                                {notification.emailSent && (
                                                    <span
                                                        className="wd-notification-email"
                                                        title={t("notifications.emailHint", { defaultValue: "This notification was also sent to your email" })}
                                                    >
                                                        <Mail className="h-3 w-3 text-slate-500" />
                                                        {t("notifications.sentEmail", { defaultValue: "Sent by Email" })}
                                                    </span>
                                                )}
                                            </div>

                                            <p dir="auto" className="wd-notification-message">
                                                {localizeMessage(notification.message, t)}
                                            </p>

                                            <p className="wd-notification-time">
                                                {localizeMessage(formatRelativeNotificationTime(notification.createdAt), t)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="wd-notification-actions">
                                        {notification.canNavigate === true && (
                                            <Button
                                                type="button"
                                                variant="secondary"
                                                size="sm"
                                                onClick={() => handleNavigateToEntity(notification)}
                                            >
                                                <span>
                                                    {meta.category === 'Product'
                                                        ? t("notifications.viewProduct", { defaultValue: "View Product" })
                                                        : notification.relatedEntityId ? t("notifications.viewSubscription", { defaultValue: "View Subscription" }) : t("notifications.viewSubscriptions", { defaultValue: "View Subscriptions" })}
                                                </span>
                                                <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                                            </Button>
                                        )}

                                        <button
                                            type="button"
                                            onClick={() => handleDeleteOne(notification._id)}
                                            disabled={isMutating || confirmClearAll}
                                            className="wd-notification-delete"
                                            title={t("notifications.delete", { defaultValue: "Delete Notification" })}
                                            aria-label={t("notifications.deleteNamed", { defaultValue: "Delete Notification: {{title}}", title: localizeMessage(notification.title, t) })}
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
            <ConfirmationModal
                isOpen={confirmClearAll}
                onClose={() => {
                    if (!mutationLockRef.current) {
                        setConfirmClearAll(false);
                    }
                }}
                onConfirm={handleClearAll}
                title={t("notifications.clearTitle", { defaultValue: "Clear All Notifications" })}
                confirmLabel={t("notifications.clearConfirm", { defaultValue: "Yes, Clear All" })}
                pendingLabel={t("notifications.clearing", { defaultValue: "Clearing..." })}
                confirmVariant="danger"
                isPending={isMutating}
            >
                <p className="text-sm text-slate-600">
                    {t("notifications.clearQuestion", { defaultValue: "Are you sure you want to permanently delete all {{n}} notifications?", n: notifications.length })}
                </p>
            </ConfirmationModal>
        </>
    );
}
