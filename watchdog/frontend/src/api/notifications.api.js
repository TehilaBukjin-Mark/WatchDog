import client from './client.js';

export async function listNotifications() {
    return client.get('/notifications');
}

export async function deleteNotification(notificationId) {
    return client.delete(`/notifications/${notificationId}`);
}

export async function deleteAllNotifications() {
    return client.delete('/notifications');
}