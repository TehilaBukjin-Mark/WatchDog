import {
    mockSubscriptionsResponse,
    mockProductsResponse,
    mockNotificationsResponse,
    mockUserResponse
} from './mockData.js';

const mockResponses = {
    '/subscriptions': mockSubscriptionsResponse,
    '/products': mockProductsResponse,
    '/notifications': mockNotificationsResponse,
    '/users/me': mockUserResponse
};

const mockClient = {
    async get(url) {
        await new Promise((resolve) => {
            setTimeout(resolve, 500);
        });

        if (!Object.hasOwn(mockResponses, url)) {
            throw {
                success: false,
                error: {
                    code: 'RESOURCE_NOT_FOUND',
                    message: 'Mock endpoint not found',
                    details: []
                }
            };
        }

        return structuredClone(mockResponses[url]);
    }
};

export default mockClient;