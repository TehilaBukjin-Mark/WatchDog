export function countUnreadNotifications(notifications = []) {
    let unreadCount = 0;

    for (const notification of notifications) {
        if (notification.isRead !== true) {
            unreadCount += 1;
        }
    }

    return unreadCount;
}

export function getNotificationCardStateClass(notification) {
    return notification.isRead === true
        ? 'wd-notification-card--read'
        : 'wd-notification-card--unread';
}

export function getNotificationNavigation(notification) {
    const entityId = notification.relatedEntityId;

    if (!entityId) {
        return {
            pathname: notification.relatedEntityType === 'Product'
                ? '/products'
                : '/subscriptions',
            state: undefined,
        };
    }

    return {
        pathname: notification.relatedEntityType === 'Product'
            ? '/products'
            : '/subscriptions',
        state: {
            notificationTarget: {
                entityType: notification.relatedEntityType,
                entityId,
            },
        },
    };
}

export function getNotificationTargetId(item) {
    const id = item.id || item._id;
    return id == null ? null : String(id);
}

export function scrollNotificationTargetIntoView(
    attributeName,
    entityId,
    root = document
) {
    const elements = root.querySelectorAll(`[${attributeName}]`);

    for (const element of elements) {
        if (element.getAttribute(attributeName) !== String(entityId) ||
            element.getClientRects().length === 0) continue;

        element.scrollIntoView({
            behavior: 'smooth',
            block: 'center',
        });
        return true;
    }

    return false;
}
