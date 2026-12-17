import client from './client.js';

export const getSubscriptions = (params) =>
    client.get('/subscriptions', params ? { params } : undefined);

export const getSubscriptionById = (id) =>
    client.get(`/subscriptions/${id}`);

export const createSubscription = (payload) =>
    client.post('/subscriptions', payload);

export const updateSubscription = (id, payload) =>
    client.put(`/subscriptions/${id}`, payload);

export const cancelSubscription = (id) =>
    client.patch(`/subscriptions/${id}/cancel`);

export const deleteSubscription = (id) =>
    client.delete(`/subscriptions/${id}`);

export const addParticipants = (id, emails) =>
    client.post(`/subscriptions/${id}/participants`, { emails });

export const respondToInvitation = (id, action) =>
    client.patch(`/subscriptions/${id}/participants/invitation`, { action });

export const updatePaymentStatus = (id, paymentStatus) =>
    client.patch(`/subscriptions/${id}/participants/payment`, { paymentStatus });

export const removeParticipant = (id, identifier) =>
    client.delete(`/subscriptions/${id}/participants/${encodeURIComponent(identifier)}`);
