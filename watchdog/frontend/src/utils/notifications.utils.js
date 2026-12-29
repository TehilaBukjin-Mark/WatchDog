export function countUnreadNotifications(notifications = []) {
    let unreadCount = 0;

    for (const notification of notifications) {
        if (notification.isRead !== true) {
            unreadCount += 1;
        }
    }

    return unreadCount;
}

const CURRENCY_SYMBOLS = { ILS: '\u20AA', USD: '$' };

export function formatNotificationMessage(message = '', formatAmount) {
    if (typeof formatAmount !== 'function') {
        return message.replace(
            /\b(ILS|USD) (?=\d)/g,
            (match, currency) => CURRENCY_SYMBOLS[currency]
        );
    }

    return message.replace(
        /(?:\b(ILS|USD)[ \t\u00a0]+|(\u20AA|\$)[ \t\u00a0]*)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?/g,
        (match, code, symbol, integer, decimal = '') => {
            const currency = code || (symbol === '$' ? 'USD' : 'ILS');
            const amount = Number(integer.replace(/,/g, '') + decimal);

            return formatAmount(amount, currency);
        }
    );
}

export function getNotificationsSummary(notifications = []) {
    const total = notifications.length;
    const unread = countUnreadNotifications(notifications);
    const summary = `${total} ${total === 1 ? 'notification' : 'notifications'}`;

    return unread > 0 ? `${summary}, ${unread} unread` : summary;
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
            behavior: 'auto',
            block: 'center',
        });
        return true;
    }

    return false;
}
