import React from 'react';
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
                    <h3>{notification.title}</h3>
                    <span
                        className="wd-notification-time"
                        title={notification.emailSent
                            ? 'This notification was also sent to your email'
                            : undefined}
                    >
                        {formatRelativeNotificationTime(notification.createdAt)}
                        {notification.emailSent && (
                            <span className="wd-notification-hidden-text">
                                {' '}Sent by Email
                            </span>
                        )}
                    </span>
                </div>

                <p className="wd-notification-message">
                    {formatNotificationMessage(notification.message)}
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
                                ? 'View product'
                                : notification.relatedEntityId
                                    ? 'View subscription'
                                    : 'View subscriptions'}
                        </span>
                        <ArrowRight aria-hidden="true" />
                    </Button>
                )}

                <IconButton
                    label={isRead ? 'Mark as unread' : 'Mark as read'}
                    className="wd-notification-read-toggle"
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
