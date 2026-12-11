export const mockSubscriptionsResponse = {
    success: true,

    data: {
        subscriptions: [
            {
                _id: '674f20001122334455667788',
                ownerUserId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'Netflix',
                category: 'Streaming',
                icon: 'netflix',
                price: 69.90,
                currency: 'ILS',
                frequency: 'monthly',
                installmentsCount: 1,
                originalBillingDate: '2026-01-31T00:00:00.000Z',
                nextBillingDate: '2026-12-31T00:00:00.000Z',
                status: 'Active',
                offer: null,
                isShared: true,
                isOwner: true,
                acceptedParticipantsCount: 3,
                totalActivePrice: 69.90,
                personalShare: 23.30,
                personalShareILS: 23.30,
                currentMonthExpectedILS: 23.30,
                canceledAt: null,
                createdAt: '2026-01-31T10:00:00.000Z'
            }
        ]
    },

    meta: {
        summary: {
            month: '2026-12',
            totalExpectedILS: 23.30,
            exchangeRateUsdToIls: 3.65,
            counts: {
                active: 1,
                trial: 0,
                introductory: 0,
                canceled: 0
            }
        }
    }
};

export const mockProductsResponse = {
    success: true,

    data: {
        products: [
            {
                _id: '674f30001122334455667799',
                userId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'DeLonghi Coffee Machine',
                purchaseDate: '2025-12-10T00:00:00.000Z',
                warrantyEndDate: '2027-12-10T00:00:00.000Z',
                isWarrantyExpired: false,
                daysUntilExpiration: 372,
                storeName: 'KSP',
                notes: 'Two-year official warranty',
                thumbnailUrl: null,
                documentsCount: 0,
                createdAt: '2025-12-10T14:00:00.000Z'
            }
        ]
    }
};

export const mockNotificationsResponse = {
    success: true,

    data: {
        notifications: [
            {
                _id: '674f40001122334455667700',
                type: 'SubscriptionBilling',
                title: 'Upcoming subscription payment',
                message: 'Your Netflix subscription will be charged tomorrow (31/12/2026).',
                relatedEntityId: '674f20001122334455667788',
                relatedEntityType: 'Subscription',
                emailSent: true,
                createdAt: '2026-12-30T08:00:00.000Z'
            }
        ]
    },

    meta: {
        totalCount: 1
    }
};

export const mockUserResponse = {
    success: true,

    data: {
        user: {
            _id: '674f1a2b3c4d5e6f7a8b9c01',
            name: 'Ayala Biton',
            email: 'ayala@example.com',
            emailNotificationsEnabled: true,
            pendingEmail: null,
            createdAt: '2025-12-01T09:00:00.000Z'
        }
    }
};

// default credentials and tokens used by mockClient for local auth/profile testing
export const mockAuthDefaults = {
    password: 'Password123!',
    existingEmails: ['ayala@example.com', 'taken@example.com'],
    validResetToken: 'mock-reset-token',
    validEmailVerifyToken: 'mock-verify-email-token',
    jwtToken: 'mock-jwt-token-674f1a2b3c4d5e6f7a8b9c01'
};