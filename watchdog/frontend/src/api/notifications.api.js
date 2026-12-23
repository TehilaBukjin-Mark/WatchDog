import client from './client.js';

export async function listNotifications() {
    return client.get('/notifications');
}

export async function markNotificationRead(notificationId) {
    return client.patch(`/notifications/${encodeURIComponent(notificationId)}/read`);
}

export async function markNotificationAsUnread(notificationId) {
    return client.patch(`/notifications/${encodeURIComponent(notificationId)}/read`, { isRead: false });
}

export async function markAllAsRead() {
    return client.patch('/notifications/read-all');
}

export async function deleteNotification(notificationId) {
    return client.delete(`/notifications/${encodeURIComponent(notificationId)}`);
}

export async function deleteAllNotifications() {
    return client.delete('/notifications');
}