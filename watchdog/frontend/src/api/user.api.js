import client from './client.js';

// protected profile endpoints (bearer token is attached automatically by apiClient)
export const getMe = () => client.get('/users/me');

export const updateProfile = (payload) => client.patch('/users/me', payload);

export const changePassword = (payload) => client.patch('/users/me/password', payload);

export const requestEmailChange = (payload) => client.post('/users/me/email-change', payload);

// public endpoint triggered from the verification link sent to the new email
export const verifyEmailChange = (payload) => client.post('/users/verify-email-change', payload);