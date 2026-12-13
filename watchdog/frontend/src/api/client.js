import apiClient from './apiClient.js';
import mockClient from '../mocks/mockClient.js';

export const selectClient = (env) => {
  const useMockApi = env?.DEV === true && env?.VITE_USE_MOCK_API === 'true';
  return useMockApi ? mockClient : apiClient;
};

export default selectClient(import.meta.env);