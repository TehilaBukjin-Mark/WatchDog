import { localizeMessage } from '../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import PageEmptyState from '../components/common/PageEmptyState.jsx';
import { getApiErrorMessage, shouldRefreshAfterMutationError } from '../utils/api-error.utils.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
    Bell,
    CreditCard,
    ShieldAlert,
    AlertTriangle,
    RefreshCw,
    CheckCircle2,
} from 'lucide-react';
import WatchDogPageHeader from '../components/common/WatchDogPageHeader.jsx';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import NotificationCard from '../components/notifications/NotificationCard';
import NotificationGroup from '../components/notifications/NotificationGroup';
import Toast from '../components/common/Toast';
import ConfirmationModal from '../components/common/ConfirmationModal.jsx';
import {
    listNotifications,
    markNotificationRead,
    markNotificationAsUnread,
    markAllAsRead,
    deleteNotification,
    deleteAllNotifications,
} from '../api/notifications.api';
import usePageData from '../context/PageDataContext.jsx';
import {
    countUnreadNotifications,
    getNotificationNavigation,

} from '../utils/notifications.utils.js';

function getNotificationMeta(notification) {
    const isProduct = notification?.relatedEntityType === 'Product' ||
        String(notification?.type || '').toUpperCase().includes('WARRANTY');

    if (isProduct) {
        return {
            category: 'Product',
            icon: ShieldAlert,
        };
    }

    return {
        category: 'Subscription',
        icon: CreditCard,
    };
}

function getNotificationId(notification) {
    return notification._id ?? notification.id;
}

export default function NotificationsPage() {
    const { t, i18n } = useTranslation();
    const language = i18n.resolvedLanguage;
    const navigate = useNavigate();
    const notificationsRequestRef = useRef(0);
    const isMountedRef = useRef(false);
    const mutationLockRef = useRef(false);
    const readRequestsRef = useRef(new Map());
    const readAllRequestRef = useRef(null);
    const viewRequestRef = useRef(0);
    const { read: readPageData, write: savePageData, isFirstPage } = usePageData();
    const [savedNotifications] = useState(() => {
        const cached = readPageData('notifications');
        return cached?.language === language ? cached?.items : undefined;
    });
    const notificationsLanguageRef = useRef(language);
    const notificationsRef = useRef(savedNotifications ?? []);
    const [isMutating, setIsMutating] = useState(false);

    const [notifications, setNotifications] = useState(savedNotifications ?? []);
    const [loading, setLoading] = useState(!savedNotifications);
    const [error, setError] = useState('');
    const [filter, setFilter] = useState('ALL'); // 'ALL' | 'Subscription' | 'Product'
    const [readFilter, setReadFilter] = useState('ALL'); // 'ALL' | 'UNREAD' | 'READ'

    const [confirmClearAll, setConfirmClearAll] = useState(false);
    const [notificationToDelete, setNotificationToDelete] = useState(null);
    const [toast, setToast] = useState(null);

    const showToast = useCallback((message, type = 'success') => {
        setToast({ id: Date.now(), message, type });
    }, []);

    const publishNotifications = useCallback(() => {
        const items = notificationsRef.current.map((item) => {
            if (readAllRequestRef.current) {
                return { ...item, isRead: true };
            }
            const pending = readRequestsRef.current.get(getNotificationId(item));
            if (pending) return { ...item, isRead: pending.isRead };
            return item;
        });
        savePageData('notifications', { language: notificationsLanguageRef.current, items });
        setNotifications(items);
        window.dispatchEvent(
            new CustomEvent('watchdog:notifications-updated', {
                detail: {
                    totalCount: items.length,
                    unreadCount: countUnreadNotifications(items),
                },
            })
        );
    }, [savePageData]);

    const updateNotifications = useCallback((update) => {
        notificationsRef.current = update(notificationsRef.current);
        publishNotifications();
    }, [publishNotifications]);

    const fetchNotifications = useCallback(async ({ silent = false } = {}) => {
        if (!isMountedRef.current) return;

        const requestId = ++notificationsRequestRef.current;
        const requestLanguage = i18n.resolvedLanguage;
        const itemsAtRequestStart = new Map(
            notificationsRef.current.map((item) => [getNotificationId(item), item])
        );

        if (!silent) {
            setLoading(true);
        }

        setError('');

        try {
            const response = await listNotifications();

            if (requestId !== notificationsRequestRef.current ||
                requestLanguage !== i18n.resolvedLanguage) return;

            notificationsLanguageRef.current = requestLanguage;
            const items = response?.data?.notifications || [];
            updateNotifications((current) => {
                const currentById = new Map(current.map((item) => [getNotificationId(item), item]));
                return items.map((item) => {
                    const id = getNotificationId(item);
                    const latest = currentById.get(id);
                    // A confirmed change made during this GET takes precedence over its snapshot.
                    if (latest && latest !== itemsAtRequestStart.get(id)) {
                        return { ...item, isRead: latest.isRead };
                    }
                    return item;
                });
            });
        } catch (err) {
            if (requestId === notificationsRequestRef.current) {
                setError(getApiErrorMessage(err, 'Failed to load notifications'));
            }
        } finally {
            if (requestId === notificationsRequestRef.current) {
                setLoading(false);
            }
        }
    }, [updateNotifications, i18n]);

    const changeReadState = (notification, isRead) => {
        const notificationId = getNotificationId(notification);
        if (readAllRequestRef.current) return isRead ? readAllRequestRef.current : false;
        const pending = readRequestsRef.current.get(notificationId);
        if (pending) return pending.isRead === isRead ? pending.promise : false;
        if ((notification.isRead === true) === isRead) return true;

        const request = (async () => {
            let saved = false;
            try {
                if (isRead) {
                    await markNotificationRead(notificationId);
                } else {
                    await markNotificationAsUnread(notificationId);
                }
                saved = true;
            } catch (err) {
                if (isMountedRef.current) {
                    const message = isRead
                        ? 'Failed to mark notification as read'
                        : 'Failed to mark notification as unread';
                    showToast(getApiErrorMessage(err, message), 'error');
                }
            } finally {
                readRequestsRef.current.delete(notificationId);
                if (!isMountedRef.current) {
                    window.dispatchEvent(new CustomEvent('watchdog:notifications-updated'));
                } else if (saved) {
                    updateNotifications((current) => current.map((item) =>
                        getNotificationId(item) === notificationId ? { ...item, isRead } : item
                    ));
                } else {
                    publishNotifications();
                }
            }
            return saved;
        })();
        readRequestsRef.current.set(notificationId, { isRead, promise: request });
        publishNotifications();
        return request;
    };

    const handleMarkAllAsRead = () => {
        if (mutationLockRef.current || countUnreadNotifications(notifications) === 0) return;

        mutationLockRef.current = true;
        setIsMutating(true);
        const request = (async () => {
            let saved = false;
            try {
                // An earlier unread write must finish before this bulk read is sent.
                const pendingUnread = [...readRequestsRef.current.values()]
                    .filter((entry) => !entry.isRead);
                if (pendingUnread.length > 0) {
                    await Promise.all(pendingUnread.map((entry) => entry.promise));
                }
                const response = await markAllAsRead();
                saved = true;
                if (isMountedRef.current) showToast(response.message);
            } catch (err) {
                if (isMountedRef.current) {
                    showToast(getApiErrorMessage(err, 'Failed to mark all notifications as read'), 'error');
                }
            } finally {
                readAllRequestRef.current = null;
                mutationLockRef.current = false;
                if (!isMountedRef.current) {
                    window.dispatchEvent(new CustomEvent('watchdog:notifications-updated'));
                } else {
                    if (saved) {
                        updateNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
                    } else {
                        publishNotifications();
                    }
                    setIsMutating(false);
                }
            }
            return saved;
        })();
        readAllRequestRef.current = request;
        publishNotifications();
    };

    useEffect(() => {
        isMountedRef.current = true;
        fetchNotifications({ silent: Boolean(savedNotifications) });

        return () => {
            isMountedRef.current = false;
            notificationsRequestRef.current += 1;
        };
    }, [fetchNotifications, savedNotifications, language]);

    const isLanguagePending = notificationsLanguageRef.current !== language;

    const visibleNotifications = useMemo(() => {
        return notifications.filter((item) =>
            (filter === 'ALL' || getNotificationMeta(item).category === filter) &&
            (readFilter === 'ALL' || (item.isRead === true) === (readFilter === 'READ'))
        );
    }, [notifications, filter, readFilter]);

    const emptyText = {
        ALL: t("notifications.emptyCategory"),
        UNREAD: t("notifications.emptyUnread"),
        READ: t("notifications.emptyRead"),
    }[readFilter];

    const showAllNotifications = () => {
        setFilter('ALL');
        setReadFilter('ALL');
    };

    const handleDeleteOne = async () => {
        if (!notificationToDelete || !isMountedRef.current || mutationLockRef.current) return;

        const notificationId = getNotificationId(notificationToDelete);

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
            setNotificationToDelete(null);
            updateNotifications((current) =>
                current.filter((notification) => getNotificationId(notification) !== notificationId)
            );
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
                setNotificationToDelete(null);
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
            updateNotifications(() => []);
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

    const handleNavigateToEntity = async (notification) => {
        const requestId = ++viewRequestRef.current;
        const id = getNotificationId(notification);
        const pending = readRequestsRef.current.get(id);
        if (pending && !pending.isRead) await pending.promise;
        if (!isMountedRef.current || requestId !== viewRequestRef.current) return;

        const current = notificationsRef.current.find((item) => getNotificationId(item) === id);
        if (!current) return;
        const saved = await changeReadState(current, true);
        if (!saved || !isMountedRef.current || requestId !== viewRequestRef.current) return;

        const destination = getNotificationNavigation(notification);
        navigate(destination.pathname, { state: destination.state });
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
                <WatchDogPageHeader
                    title={t("notifications.title")}
                    subtitle={countUnreadNotifications(notifications) > 0 ? t("notifications.summaryUnread", { count: notifications.length, total: notifications.length, unread: countUnreadNotifications(notifications) }) : t("notifications.totalCount", { count: notifications.length })}
                    className="wd-notifications-hero"
                />

                <div className="wd-notification-toolbar">
                    {notifications.length > 0 && (
                        <div className="wd-notification-tabs">
                            {[
                                { key: 'ALL', label: t("notifications.all") },
                                { key: 'Subscription', label: t("notifications.subscriptions") },
                                { key: 'Product', label: t("notifications.products") },
                            ].map((tab) => (
                                <button
                                    key={tab.key}
                                    type="button"
                                    aria-pressed={filter === tab.key}
                                    onClick={() => (tab.key === 'ALL'
                                        ? showAllNotifications()
                                        : setFilter(tab.key))}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="wd-notification-tools">
                        {notifications.length > 0 && (
                            <div className="wd-notification-read-filter">
                                {[
                                    { key: 'UNREAD', label: t("notifications.unread") },
                                    { key: 'READ', label: t("notifications.read") },
                                ].map(({ key, label }) => (
                                    <button
                                        key={key}
                                        type="button"
                                        className={`wd-notification-read-filter--${key.toLowerCase()}`}
                                        aria-pressed={readFilter === key}
                                        onClick={() => setReadFilter((current) => (
                                            current === key ? 'ALL' : key
                                        ))}
                                    >
                                        {label}
                                    </button>
                                ))}
                            </div>
                        )}
                        <button
                            type="button"
                            className="wd-notification-text-button"
                            onClick={handleMarkAllAsRead}
                            disabled={isMutating || loading || isLanguagePending || Boolean(error) ||
                                countUnreadNotifications(notifications) === 0}
                        >
                            {t("notifications.markAllRead")}
                        </button>
                        {notifications.length > 0 && (
                            <button
                                type="button"
                                className="wd-notification-text-button"
                                onClick={() => {
                                    if (!mutationLockRef.current) {
                                        setConfirmClearAll(true);
                                    }
                                }}
                                disabled={isMutating || loading || isLanguagePending || Boolean(error)}
                            >
                                {t("notifications.clearAll")}
                            </button>
                        )}
                    </div>
                </div>

                {/* Content */}
                {(loading || (isLanguagePending && !error)) ? (isFirstPage || isLanguagePending) && (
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
                    <PageEmptyState icon={CheckCircle2} title={t("notifications.empty")} />
                ) : visibleNotifications.length === 0 ? (
                    <Card className="wd-notification-empty">
                        <Bell className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-600">
                            {emptyText}
                        </p>
                        <Button variant="secondary" size="sm" onClick={showAllNotifications}>
                            {t("notifications.viewAll")}
                        </Button>
                    </Card>
                ) : (
                    <div className={`wd-notification-groups ${filter !== 'ALL' ? 'wd-notification-groups--single' : ''}`}>
                        {[
                            {
                                category: 'Subscription',
                                title: t("notifications.subscriptions"),
                                icon: CreditCard,
                            },
                            {
                                category: 'Product',
                                title: t("notifications.products"),
                                icon: ShieldAlert,
                            },
                        ]
                            .filter((group) => filter === 'ALL' || filter === group.category)
                            .map((group) => {
                                const items = visibleNotifications.filter(
                                    (item) => getNotificationMeta(item).category === group.category
                                );

                                return (
                                    <NotificationGroup
                                        key={group.category}
                                        title={group.title}
                                        icon={group.icon}
                                        count={items.length}
                                        emptyText={emptyText}
                                    >
                                        {items.map((notification) => {
                                            const notificationId = getNotificationId(notification);

                                            return (
                                                <NotificationCard
                                                    key={notificationId}
                                                    notification={notification}
                                                    meta={getNotificationMeta(notification)}
                                                    onRead={() => void changeReadState(notification, true)}
                                                    onUnread={() => void changeReadState(notification, false)}
                                                    onNavigate={() => handleNavigateToEntity(notification)}
                                                    onDelete={() => setNotificationToDelete(notification)}
                                                    actionsDisabled={isMutating || confirmClearAll}
                                                    readToggleDisabled={
                                                        isMutating ||
                                                        confirmClearAll ||
                                                        readRequestsRef.current.has(notificationId)
                                                    }
                                                />
                                            );
                                        })}
                                    </NotificationGroup>
                                );
                            })}
                    </div>
                )}
            </div>

            {/* Delete One Confirmation Modal */}
            <ConfirmationModal
                isOpen={Boolean(notificationToDelete)}
                onClose={() => {
                    if (!mutationLockRef.current) {
                        setNotificationToDelete(null);
                    }
                }}
                onConfirm={handleDeleteOne}
                title={t("notifications.delete")}
                confirmLabel={t("notifications.deleteConfirm")}
                pendingLabel={t("notifications.deleting")}
                confirmVariant="danger"
                isPending={isMutating}
            >
                <p>
                    {t("notifications.deleteQuestion", {
                        title: localizeMessage(notificationToDelete?.title ?? '', t),
                    })}
                </p>
            </ConfirmationModal>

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
                <p>
                    {t("notifications.clearQuestion", { n: notifications.length })}
                </p>
            </ConfirmationModal>
        </>
    );
}
