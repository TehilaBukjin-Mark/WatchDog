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
                participants: [
                    {
                        userId: '674f1a2b3c4d5e6f7a8b9c01',
                        name: 'Ayala Biton',
                        email: 'ayala@example.com',
                        isOwner: true,
                        invitationStatus: 'Accepted',
                        paymentStatus: 'Paid',
                        paidAt: '2026-12-03T09:15:00.000Z',
                        shareAmount: 23.30
                    },
                    {
                        userId: '674f1a2b3c4d5e6f7a8b9c02',
                        name: 'Dana Cohen',
                        email: 'dana@example.com',
                        isOwner: false,
                        invitationStatus: 'Accepted',
                        paymentStatus: 'Unpaid',
                        paidAt: null,
                        shareAmount: 23.30
                    },
                    {
                        userId: '674f1a2b3c4d5e6f7a8b9c03',
                        name: 'Noa Levi',
                        email: 'noa@example.com',
                        isOwner: false,
                        invitationStatus: 'Accepted',
                        paymentStatus: 'Unpaid',
                        paidAt: null,
                        shareAmount: 23.30
                    }
                ],
                isShared: true,
                isOwner: true,
                acceptedParticipantsCount: 3,
                totalActivePrice: 69.90,
                personalShare: 23.30,
                personalShareILS: 23.30,
                currentMonthExpectedILS: 23.30,
                canceledAt: null,
                createdAt: '2026-01-31T10:00:00.000Z'
            },
            {
                _id: '674f20001122334455667789',
                ownerUserId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'iCloud+ 200GB',
                category: 'Cloud',
                icon: 'icloud',
                price: 11.90,
                currency: 'ILS',
                frequency: 'monthly',
                installmentsCount: 1,
                originalBillingDate: '2026-03-10T00:00:00.000Z',
                nextBillingDate: '2027-01-10T00:00:00.000Z',
                status: 'Active',
                offer: null,
                participants: [],
                isShared: false,
                isOwner: true,
                acceptedParticipantsCount: 0,
                totalActivePrice: 11.90,
                personalShare: 11.90,
                personalShareILS: 11.90,
                currentMonthExpectedILS: 11.90,
                canceledAt: null,
                createdAt: '2026-03-10T08:00:00.000Z'
            },
            {
                _id: '674f20001122334455667790',
                ownerUserId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'Adobe Creative Cloud',
                category: 'Software',
                icon: 'adobe',
                price: 59.99,
                currency: 'USD',
                frequency: 'monthly',
                installmentsCount: 1,
                originalBillingDate: '2026-11-01T00:00:00.000Z',
                nextBillingDate: '2027-01-01T00:00:00.000Z',
                status: 'Introductory',
                offer: {
                    type: 'introductoryPrice',
                    startDate: '2026-11-01T00:00:00.000Z',
                    endDate: '2027-02-01T00:00:00.000Z',
                    price: 29.99,
                    currency: 'USD',
                    frequency: 'monthly'
                },
                participants: [],
                isShared: false,
                isOwner: true,
                acceptedParticipantsCount: 0,
                totalActivePrice: 29.99,
                personalShare: 29.99,
                personalShareILS: 109.46,
                currentMonthExpectedILS: 109.46,
                canceledAt: null,
                createdAt: '2026-11-01T12:00:00.000Z'
            },
            {
                _id: '674f20001122334455667791',
                ownerUserId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'JetBrains All Products',
                category: 'Software',
                icon: 'jetbrains',
                price: 120.00,
                currency: 'USD',
                frequency: 'yearly',
                installmentsCount: 12,
                originalBillingDate: '2026-06-15T00:00:00.000Z',
                nextBillingDate: '2027-06-15T00:00:00.000Z',
                status: 'Active',
                offer: null,
                participants: [],
                isShared: false,
                isOwner: true,
                acceptedParticipantsCount: 0,
                totalActivePrice: 120.00,
                personalShare: 120.00,
                personalShareILS: 438.00,
                currentMonthExpectedILS: 36.50,
                canceledAt: null,
                createdAt: '2026-06-15T09:00:00.000Z'
            },
            {
                _id: '674f20001122334455667792',
                ownerUserId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'Apple TV+',
                category: 'Streaming',
                icon: 'apple-tv',
                price: 34.90,
                currency: 'ILS',
                frequency: 'monthly',
                installmentsCount: 1,
                originalBillingDate: '2026-12-01T00:00:00.000Z',
                nextBillingDate: '2026-12-31T00:00:00.000Z',
                status: 'Trial',
                offer: {
                    type: 'freeTrial',
                    startDate: '2026-12-01T00:00:00.000Z',
                    endDate: '2026-12-31T00:00:00.000Z',
                    price: 0,
                    currency: 'ILS',
                    frequency: 'monthly'
                },
                participants: [],
                isShared: false,
                isOwner: true,
                acceptedParticipantsCount: 0,
                totalActivePrice: 0,
                personalShare: 0,
                personalShareILS: 0,
                currentMonthExpectedILS: 0,
                canceledAt: null,
                createdAt: '2026-12-01T14:00:00.000Z'
            },
            {
                _id: '674f20001122334455667793',
                ownerUserId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'Disney+',
                category: 'Streaming',
                icon: 'disney',
                price: 44.90,
                currency: 'ILS',
                frequency: 'monthly',
                installmentsCount: 1,
                originalBillingDate: '2026-04-05T00:00:00.000Z',
                nextBillingDate: '2026-12-05T00:00:00.000Z',
                status: 'Canceled',
                offer: null,
                participants: [],
                isShared: false,
                isOwner: true,
                acceptedParticipantsCount: 0,
                totalActivePrice: 44.90,
                personalShare: 44.90,
                personalShareILS: 44.90,
                currentMonthExpectedILS: 0,
                canceledAt: '2026-11-28T16:20:00.000Z',
                createdAt: '2026-04-05T11:00:00.000Z'
            }
        ]
    },
    meta: {
        summary: {
            month: '2026-12',
            totalExpectedILS: 181.16,
            exchangeRateUsdToIls: 3.65,
            counts: {
                active: 3,
                trial: 1,
                introductory: 1,
                canceled: 1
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