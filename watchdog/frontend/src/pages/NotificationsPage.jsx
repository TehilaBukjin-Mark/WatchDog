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
import AppLayout from '../components/layout/AppLayout';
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
            badgeLabel: 'אחריות ומוצרים',
            badgeVariant: 'warning',
            icon: ShieldAlert,
            iconBg: 'bg-amber-50 text-amber-600',
        };
    }

    return {
        category: 'Subscription',
        badgeLabel: 'מנויים וחיובים',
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
            setError(err?.error?.message || 'אירעה שגיאה בטעינת ההתראות');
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
            showToast('ההתראה נמחקה');
        } catch (err) {
            showToast(err?.error?.message || 'מחיקת ההתראה נכשלה', 'error');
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
            showToast('כל ההתראות נמחקו בהצלחה');
        } catch (err) {
            showToast(err?.error?.message || 'ניקוי ההתראות נכשל', 'error');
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
        navigate('/subscriptions');
    };

    return (
        <AppLayout>
            {toast && (
                <Toast
                    key={toast.id}
                    message={toast.message}
                    type={toast.type}
                    onClose={() => setToast(null)}
                />
            )}

            <div className="space-y-6">
                <PageHeader
                    title="מרכז התראות"
                    subtitle="התראות חכמות על חידושי מנויים, סיום תקופות ניסיון ותפוגת אחריות למוצרים"
                    actions={
                        notifications.length > 0 && (
                            <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => setConfirmClearAll(true)}
                            >
                                <Trash2 className="h-4 w-4 ml-1.5 text-red-500" />
                                נקה הכל ({notifications.length})
                            </Button>
                        )
                    }
                />

                {/* Filter Bar */}
                {notifications.length > 0 && (
                    <div className="flex items-center justify-between">
                        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs shadow-2xs">
                            {[
                                { key: 'ALL', label: `הכל (${notifications.length})` },
                                { key: 'Subscription', label: 'מנויים וחיובים' },
                                { key: 'Product', label: 'אחריות ומוצרים' },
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
                    <div className="space-y-3">
                        {[1, 2, 3].map((n) => (
                            <Card key={n} className="p-5 flex items-center gap-4 animate-pulse">
                                <div className="h-11 w-11 rounded-2xl bg-slate-200" />
                                <div className="flex-1 space-y-2">
                                    <div className="h-4 w-1/3 rounded bg-slate-200" />
                                    <div className="h-3 w-2/3 rounded bg-slate-100" />
                                </div>
                            </Card>
                        ))}
                    </div>
                ) : error ? (
                    <Card className="p-10 text-center space-y-4">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-red-50 text-red-600">
                            <AlertTriangle className="h-6 w-6" />
                        </div>
                        <div className="space-y-1">
                            <h3 className="text-base font-bold text-slate-900">שגיאה בטעינת ההתראות</h3>
                            <p className="text-sm text-slate-500">{error}</p>
                        </div>
                        <Button variant="secondary" onClick={fetchNotifications}>
                            <RefreshCw className="h-4 w-4 ml-1.5" />
                            ניסיון חוזר
                        </Button>
                    </Card>
                ) : notifications.length === 0 ? (
                    <Card className="p-12 text-center space-y-4">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                            <CheckCircle2 className="h-7 w-7" />
                        </div>
                        <div className="max-w-md mx-auto space-y-1.5">
                            <h3 className="text-lg font-bold text-slate-900">אין התראות חדשות</h3>
                            <p className="text-sm text-slate-500">
                                הכל מעודכן! כשיתקרב מועד חיוב של מנוי או פקיעת אחריות של מוצר, נעדכן
                                אותך כאן (וגם במייל אם הפעלת התראות דוא״ל).
                            </p>
                        </div>
                    </Card>
                ) : visibleNotifications.length === 0 ? (
                    <Card className="p-10 text-center space-y-3">
                        <Bell className="mx-auto h-8 w-8 text-slate-300" />
                        <p className="text-sm font-medium text-slate-600">
                            אין התראות בקטגוריה שנבחרה.
                        </p>
                        <Button variant="secondary" size="sm" onClick={() => setFilter('ALL')}>
                            הצגת כל ההתראות
                        </Button>
                    </Card>
                ) : (
                    <div className="space-y-3">
                        {visibleNotifications.map((notification) => {
                            const meta = getNotificationMeta(notification);
                            const IconComponent = meta.icon;

                            return (
                                <Card
                                    key={notification._id}
                                    className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between hover:border-slate-300 transition-colors"
                                >
                                    <div className="flex items-start gap-4 min-w-0 flex-1">
                                        <div
                                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${meta.iconBg}`}
                                        >
                                            <IconComponent className="h-5 w-5" />
                                        </div>

                                        <div className="min-w-0 flex-1 space-y-1.5">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h3 className="text-sm font-bold text-slate-900">
                                                    {notification.title}
                                                </h3>
                                                <StatusBadge variant={meta.badgeVariant}>
                                                    {meta.badgeLabel}
                                                </StatusBadge>
                                                {notification.emailSent && (
                                                    <span
                                                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600"
                                                        title="התראה זו נשלחה גם לכתובת הדוא״ל שלך"
                                                    >
                                                        <Mail className="h-3 w-3 text-slate-500" />
                                                        נשלח גם במייל
                                                    </span>
                                                )}
                                            </div>

                                            <p className="text-sm text-slate-600 leading-relaxed">
                                                {notification.message}
                                            </p>

                                            <p className="text-xs text-slate-400">
                                                {formatRelativeNotificationTime(notification.createdAt)}
                                            </p>
                                        </div>
                                    </div>

                                    <div className="flex items-center justify-end gap-2 shrink-0 border-t border-slate-100 pt-3 sm:border-0 sm:pt-0">
                                        <Button
                                            type="button"
                                            variant="secondary"
                                            size="sm"
                                            onClick={() => handleNavigateToEntity(notification)}
                                        >
                                            <span>
                                                {meta.category === 'Product'
                                                    ? 'לצפייה במוצר'
                                                    : 'לצפייה במנויים'}
                                            </span>
                                            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
                                        </Button>

                                        <button
                                            type="button"
                                            onClick={() => handleDeleteOne(notification._id)}
                                            disabled={deletingId === notification._id}
                                            className="rounded-xl border border-slate-200 p-2 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 transition-colors disabled:opacity-50"
                                            title="מחיקת התראה"
                                            aria-label={`מחיקת התראה: ${notification.title}`}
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
                    className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
                    role="dialog"
                    aria-modal="true"
                >
                    <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200 space-y-4">
                        <h3 className="text-lg font-bold text-slate-900">ניקוי כל ההתראות</h3>
                        <p className="text-sm text-slate-600">
                            האם את בטוחה שברצונך למחוק לצמיתות את כל {notifications.length} ההתראות?
                        </p>
                        <div className="flex items-center justify-end gap-3 pt-2">
                            <Button
                                variant="secondary"
                                onClick={() => setConfirmClearAll(false)}
                                disabled={clearingAll}
                            >
                                ביטול
                            </Button>
                            <Button
                                variant="danger"
                                onClick={handleClearAll}
                                disabled={clearingAll}
                            >
                                {clearingAll ? 'מנקה...' : 'כן, מחיקת הכל'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </AppLayout>
    );
}