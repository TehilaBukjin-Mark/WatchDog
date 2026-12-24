import client from './client.js';

// public authentication endpoints matching the backend api contract
export const register = (payload) => client.post('/auth/register', payload);

export const login = (payload) => client.post('/auth/login', payload);

export const googleLogin = (payload) => client.post('/auth/google', payload);

export const forgotPassword = (payload) => client.post('/auth/forgot-password', payload);

export const resetPassword = (payload) => client.post('/auth/reset-password', payload);