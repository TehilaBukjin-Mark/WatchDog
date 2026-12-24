import React from 'react';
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
                        <h3>{notification.title}</h3>
                        <StatusBadge variant={meta.badgeVariant}>
                            {meta.badgeLabel}
                        </StatusBadge>
                    </div>

                    <p className="wd-notification-message">
                        {notification.message}
                    </p>

                    <div className="wd-notification-meta">
                        <span className="wd-notification-time">
                            {formatRelativeNotificationTime(notification.createdAt)}
                        </span>

                        {notification.emailSent && (
                            <span
                                className="wd-notification-email"
                                title="This notification was also sent to your email"
                            >
                                <Mail aria-hidden="true" />
                                Sent by Email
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
                                ? 'View Product'
                                : notification.relatedEntityId
                                    ? 'View Subscription'
                                    : 'View Subscriptions'}
                        </span>
                        <ArrowRight aria-hidden="true" />
                    </Button>
                )}

                {notification.isRead === true && (
                    <IconButton
                        label="Mark as unread"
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
                    label={`Delete Notification: ${notification.title}`}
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
