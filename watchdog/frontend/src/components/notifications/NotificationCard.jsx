import React from 'react';
import { useTranslation } from 'react-i18next';
import { localizeMessage } from '../../i18n/messages.js';
import { Mail, Trash2, ArrowRight } from 'lucide-react';
import Card from '../common/Card';
import Button from '../common/Button';
import IconButton from '../common/IconButton';
import StatusBadge from '../common/StatusBadge';
import { formatRelativeNotificationTime } from '../../utils/products.utils';
import { getNotificationCardStateClass } from '../../utils/notifications.utils';

export default function NotificationCard({
    notification,
    meta,
    onRead,
    onUnread,
    onNavigate,
    onDelete,
    actionsDisabled = false,
    unreadDisabled = false,
}) {
    const { t } = useTranslation();
    const Icon = meta.icon;

    return (
        <Card
            className={`wd-notification-card ${getNotificationCardStateClass(notification)}`}
            data-notification-id={notification._id ?? notification.id}
            onClick={() => {
                if (!notification.isRead) onRead();
            }}
        >
            <div className="wd-notification-main">
                <div className={`wd-notification-icon ${meta.iconBg}`}>
                    <Icon aria-hidden="true" />
                </div>

                <div className="wd-notification-info">
                    <div className="wd-notification-title">
                        <h3 dir="auto">{localizeMessage(notification.title, t)}</h3>
                        <StatusBadge variant={meta.badgeVariant}>
                            {meta.category === "Product" ? t("notifications.products") : t("notifications.subscriptions")}
                        </StatusBadge>
                    </div>

                    <p className="wd-notification-message" dir="auto">
                        {localizeMessage(notification.message, t)}
                    </p>

                    <div className="wd-notification-meta">
                        <span className="wd-notification-time">
                            {localizeMessage(formatRelativeNotificationTime(notification.createdAt), t)}
                        </span>

                        {notification.emailSent && (
                            <span
                                className="wd-notification-email"
                                title={t("notifications.emailHint")}
                            >
                                <Mail aria-hidden="true" />
                                {t("notifications.sentEmail")}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="wd-notification-actions">
                {notification.canNavigate === true && (
                    <Button
                        variant="secondary"
                        size="sm"
                        onClick={(event) => {
                            event.stopPropagation();
                            onNavigate();
                        }}
                    >
                        <span>
                            {meta.category === 'Product'
                                ? t("notifications.viewProduct")
                                : notification.relatedEntityId
                                    ? t("notifications.viewSubscription")
                                    : t("notifications.viewSubscriptions")}
                        </span>
                        <ArrowRight aria-hidden="true" />
                    </Button>
                )}

                {notification.isRead === true && (
                    <IconButton
                        label={t("notifications.markUnread")}
                        className="wd-notification-unread"
                        indicator
                        disabled={unreadDisabled}
                        onClick={(event) => {
                            event.stopPropagation();
                            onUnread();
                        }}
                    >
                        <Mail />
                    </IconButton>
                )}

                <IconButton
                    label={t("notifications.deleteNamed", { title: localizeMessage(notification.title, t) })}
                    className="wd-notification-delete"
                    variant="danger"
                    disabled={actionsDisabled}
                    onClick={(event) => {
                        event.stopPropagation();
                        onDelete();
                    }}
                >
                    <Trash2 />
                </IconButton>
            </div>
        </Card>
    );
}
