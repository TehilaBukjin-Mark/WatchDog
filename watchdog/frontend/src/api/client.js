import apiClient from './apiClient.js';
import mockClient from '../mocks/mockClient.js';

const useMockApi =
import.meta.env.DEV &&
import.meta.env.VITE_USE_MOCK_API === 'true';
const client = useMockApi ? mockClient : apiClient;

export default client;
