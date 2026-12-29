import React from 'react';
import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';
import { useTranslation } from 'react-i18next';
import { localizeMessage } from '../../i18n/messages.js';
import { Mail, MailOpen, Trash2, ArrowRight } from 'lucide-react';
import Card from '../common/Card';
import Button from '../common/Button';
import IconButton from '../common/IconButton';
import { formatRelativeNotificationTime } from '../../utils/products.utils';
import {
    formatNotificationMessage,
    getNotificationCardStateClass,
} from '../../utils/notifications.utils';

export default function NotificationCard({
    notification,
    meta,
    onRead,
    onUnread,
    onNavigate,
    onDelete,
    actionsDisabled = false,
    readToggleDisabled = false,
}) {
    const { t } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();
    const Icon = meta.icon;
    const isRead = notification.isRead === true;

    return (
        <Card
            className={`wd-notification-card ${getNotificationCardStateClass(notification)}`}
            data-notification-id={notification._id ?? notification.id}
            onClick={() => {
                if (!notification.isRead) onRead();
            }}
        >
            <div className="wd-notification-icon">
                <Icon aria-hidden="true" />
            </div>

            <div className="wd-notification-info">
                <div className="wd-notification-title">
                    <h3 dir="auto">{localizeMessage(notification.title, t)}</h3>
                    <span
                        className="wd-notification-time"
                        title={notification.emailSent
                            ? t("notifications.emailHint")
                            : undefined}
                    >
                        {localizeMessage(formatRelativeNotificationTime(notification.createdAt), t)}
                        {notification.emailSent && (
                            <span className="wd-notification-hidden-text">
                                {' '}{t("notifications.sentEmail")}
                            </span>
                        )}
                    </span>
                </div>

                <p className="wd-notification-message" dir="auto">
                    {formatNotificationMessage(
                        localizeMessage(notification.message, t),
                        formatDisplayCurrency
                    )}
                </p>
            </div>

            <div className="wd-notification-actions">
                {notification.canNavigate === true && (
                    <Button
                        variant="secondary"
                        className="wd-notification-view"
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

                <IconButton
                    label={isRead ? t("notifications.markUnread") : t("notifications.markRead")}
                    className="wd-notification-read-toggle"
                    size="compact"
                    variant="muted"
                    indicator={isRead}
                    disabled={readToggleDisabled}
                    onClick={(event) => {
                        event.stopPropagation();
                        if (isRead) onUnread();
                        else onRead();
                    }}
                >
                    {isRead ? <Mail /> : <MailOpen />}
                </IconButton>

                <IconButton
                    label={t("notifications.deleteNamed", { title: localizeMessage(notification.title, t) })}
                    className="wd-notification-delete"
                    size="compact"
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
