export const MOCK_REFERENCE_DATE = '2026-12-15T00:00:00.000Z';
export const MOCK_EXCHANGE_RATE = 3.65;
export const MOCK_CURRENT_USER_ID = '674f1a2b3c4d5e6f7a8b9c01';

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const toSubscriptionListItem = (subscription) => {
    const { participants: _participants, ...listItem } = subscription;
    return listItem;
};

export const computeMockSubscriptionsSummary = (
    subscriptions,
    referenceDate = MOCK_REFERENCE_DATE,
    exchangeRate = MOCK_EXCHANGE_RATE
) => {
    const counts = {
        active: 0,
        trial: 0,
        introductory: 0,
        canceled: 0
    };
    let totalExpectedILS = 0;

    for (const sub of subscriptions) {
        totalExpectedILS += Number(sub.currentMonthExpectedILS || 0);
        if (sub.status === 'Active') counts.active += 1;
        else if (sub.status === 'Trial') counts.trial += 1;
        else if (sub.status === 'Introductory') counts.introductory += 1;
        else if (sub.status === 'Canceled') counts.canceled += 1;
    }

    return {
        month: referenceDate.slice(0, 7),
        totalExpectedILS: round2(totalExpectedILS),
        exchangeRateUsdToIls: exchangeRate,
        counts
    };
};

export const mockSubscriptionDetails = [
    {
        _id: '674f20001122334455667788',
        ownerUserId: MOCK_CURRENT_USER_ID,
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
                userId: MOCK_CURRENT_USER_ID,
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
        _id: '674f20001122334455667794',
        ownerUserId: '674f1a2b3c4d5e6f7a8b9c02',
        name: 'Spotify Family',
        category: 'Music',
        icon: 'spotify',
        price: 39.90,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        originalBillingDate: '2026-05-20T00:00:00.000Z',
        nextBillingDate: '2026-12-20T00:00:00.000Z',
        status: 'Active',
        offer: null,
        participants: [
            {
                userId: '674f1a2b3c4d5e6f7a8b9c02',
                name: 'Dana Cohen',
                email: 'dana@example.com',
                isOwner: true,
                invitationStatus: 'Accepted',
                paymentStatus: 'Paid',
                paidAt: '2026-12-01T10:00:00.000Z',
                shareAmount: 19.95
            },
            {
                userId: MOCK_CURRENT_USER_ID,
                name: 'Ayala Biton',
                email: 'ayala@example.com',
                isOwner: false,
                invitationStatus: 'Accepted',
                paymentStatus: 'Unpaid',
                paidAt: null,
                shareAmount: 19.95
            }
        ],
        isShared: true,
        isOwner: false,
        acceptedParticipantsCount: 2,
        totalActivePrice: 39.90,
        personalShare: 19.95,
        personalShareILS: 19.95,
        currentMonthExpectedILS: 19.95,
        canceledAt: null,
        createdAt: '2026-05-20T09:00:00.000Z'
    },
    {
        _id: '674f20001122334455667789',
        ownerUserId: MOCK_CURRENT_USER_ID,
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
        ownerUserId: MOCK_CURRENT_USER_ID,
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
        ownerUserId: MOCK_CURRENT_USER_ID,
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
        ownerUserId: MOCK_CURRENT_USER_ID,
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
        ownerUserId: MOCK_CURRENT_USER_ID,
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
];

export const mockPendingSubscription = {
    _id: '674f20001122334455667795',
    ownerUserId: '674f1a2b3c4d5e6f7a8b9c02',
    name: 'YouTube Premium',
    category: 'Streaming',
    icon: null,
    price: 47.90,
    currency: 'ILS',
    frequency: 'monthly',
    installmentsCount: 1,
    originalBillingDate: '2026-12-01T00:00:00.000Z',
    nextBillingDate: '2027-01-01T00:00:00.000Z',
    status: 'Active',
    offer: null,
    participants: [
        {
            userId: '674f1a2b3c4d5e6f7a8b9c02',
            name: 'Dana Cohen',
            email: 'dana@example.com',
            isOwner: true,
            invitationStatus: 'Accepted',
            paymentStatus: 'Paid',
            paidAt: '2026-12-01T10:00:00.000Z',
            shareAmount: 47.90
        },
        {
            userId: MOCK_CURRENT_USER_ID,
            name: 'Ayala Biton',
            email: 'ayala@example.com',
            isOwner: false,
            invitationStatus: 'Pending',
            paymentStatus: 'Unpaid',
            paidAt: null,
            shareAmount: 0
        }
    ],
    isShared: true,
    isOwner: false,
    acceptedParticipantsCount: 1,
    totalActivePrice: 47.90,
    personalShare: 0,
    personalShareILS: 0,
    currentMonthExpectedILS: 0,
    canceledAt: null,
    createdAt: '2026-12-01T09:00:00.000Z'
};

export const mockSubscriptionsResponse = {
    success: true,
    data: {
        subscriptions: mockSubscriptionDetails.map(toSubscriptionListItem)
    },
    meta: {
        summary: computeMockSubscriptionsSummary(mockSubscriptionDetails)
    }
};

export const mockUserResponse = {
    success: true,
    data: {
        user: {
            _id: MOCK_CURRENT_USER_ID,
            name: 'Ayala Biton',
            email: 'ayala@example.com',
            pendingEmail: null,
            emailNotificationsEnabled: true,
            preferredLanguage: 'en',
            createdAt: '2026-01-10T08:00:00.000Z',
            updatedAt: '2026-12-01T12:00:00.000Z',
        },
    },
    meta: {},
};

export const mockAuthResponse = {
    success: true,
    data: {
        token: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.mock-watchdog-token',
        user: mockUserResponse.data.user,
    },
    meta: {},
};

export const mockProductsResponse = {
    success: true,
    data: {
        products: [
            {
                _id: '674f30001122334455667701',
                userId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'MacBook Pro 14"',
                purchaseDate: '2025-12-28T00:00:00.000Z',
                warrantyEndDate: '2026-12-28T00:00:00.000Z',
                storeName: 'iDigital',
                notes: 'מחשב עבודה ראשי - אחריות יבואן רשמי',
                documentsCount: 2,
                thumbnailUrl: '/api/v1/products/674f30001122334455667701/documents/674f40001122334455667701/file',
                daysUntilExpiration: 13,
                isWarrantyExpired: false,
                documents: [
                    {
                        _id: '674f40001122334455667701',
                        fileName: 'macbook-pro-14.png',
                        filePath: '/api/v1/products/674f30001122334455667701/documents/674f40001122334455667701/file',
                        mimeType: 'image/png',
                        type: 'ProductImage',
                        uploadedAt: '2025-12-28T10:15:00.000Z',
                    },
                    {
                        _id: '674f40001122334455667702',
                        fileName: 'idigital-receipt-macbook.pdf',
                        filePath: '/api/v1/products/674f30001122334455667701/documents/674f40001122334455667702/file',
                        mimeType: 'application/pdf',
                        type: 'Receipt',
                        uploadedAt: '2025-12-28T10:16:00.000Z',
                    },
                ],
                createdAt: '2025-12-28T10:00:00.000Z',
                updatedAt: '2025-12-28T10:16:00.000Z',
            },
            {
                _id: '674f30001122334455667702',
                userId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'מכונת קפה DeLonghi Magnifica',
                purchaseDate: '2026-06-15T00:00:00.000Z',
                warrantyEndDate: '2028-06-15T00:00:00.000Z',
                storeName: 'KSP',
                notes: 'אחריות יצרן לשנתיים כולל שירות עד הבית',
                documentsCount: 2,
                thumbnailUrl: null,
                daysUntilExpiration: 548,
                isWarrantyExpired: false,
                documents: [
                    {
                        _id: '674f40001122334455667703',
                        fileName: 'delonghi-warranty-cert.pdf',
                        filePath: '/api/v1/products/674f30001122334455667702/documents/674f40001122334455667703/file',
                        mimeType: 'application/pdf',
                        type: 'WarrantyCertificate',
                        uploadedAt: '2026-06-15T14:20:00.000Z',
                    },
                    {
                        _id: '674f40001122334455667704',
                        fileName: 'ksp-invoice-8821.pdf',
                        filePath: '/api/v1/products/674f30001122334455667702/documents/674f40001122334455667704/file',
                        mimeType: 'application/pdf',
                        type: 'Receipt',
                        uploadedAt: '2026-06-15T14:21:00.000Z',
                    },
                ],
                createdAt: '2026-06-15T14:00:00.000Z',
                updatedAt: '2026-06-15T14:21:00.000Z',
            },
            {
                _id: '674f30001122334455667703',
                userId: '674f1a2b3c4d5e6f7a8b9c01',
                name: 'אוזניות Sony WH-1000XM5',
                purchaseDate: '2025-10-01T00:00:00.000Z',
                warrantyEndDate: '2026-10-01T00:00:00.000Z',
                storeName: 'Bug',
                notes: 'צבע שחור מט - נרכש באילת',
                documentsCount: 0,
                thumbnailUrl: null,
                daysUntilExpiration: -75,
                isWarrantyExpired: true,
                documents: [],
                createdAt: '2025-10-01T16:30:00.000Z',
                updatedAt: '2025-10-01T16:40:00.000Z',
            },
        ],
    },
    meta: {},
};

export const mockNotificationsResponse = {
    success: true,
    data: {
        notifications: [
            {
                _id: '674f40001122334455667711',
                type: 'SubscriptionBilling',
                title: 'Upcoming subscription payment',
                message: 'Your Netflix subscription renews on December 31, 2026. Your share is ILS 23.30.',
                relatedEntityId: '674f20001122334455667788',
                relatedEntityType: 'Subscription',
                emailSent: true,
                createdAt: '2026-12-15T09:00:00.000Z'
            },
            {
                _id: '674f40001122334455667701',
                type: 'SharedInvite',
                title: 'Shared subscription invitation',
                message: 'Dana Cohen invited you to join YouTube Premium.',
                relatedEntityId: mockPendingSubscription._id,
                relatedEntityType: 'Subscription',
                emailSent: true,
                createdAt: '2026-12-15T09:00:00.000Z'
            },
            {
                _id: '674f40001122334455667712',
                type: 'OfferEnding',
                title: 'Free trial ending soon',
                message: 'Your Apple TV+ trial ends on December 31, 2026. The regular price is ILS 34.90 per month.',
                relatedEntityId: '674f20001122334455667792',
                relatedEntityType: 'Subscription',
                emailSent: true,
                createdAt: '2026-12-14T18:30:00.000Z'
            },
            {
                _id: '674f40001122334455667713',
                type: 'WarrantyExpiring',
                title: 'Warranty expiring soon',
                message: 'Your MacBook Pro warranty expires on December 28, 2026.',
                relatedEntityId: '674f30001122334455667701',
                relatedEntityType: 'Product',
                emailSent: false,
                createdAt: '2026-12-13T08:00:00.000Z'
            }
        ]
    },
    meta: {
        totalCount: 4
    }
};
