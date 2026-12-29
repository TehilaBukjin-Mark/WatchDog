import { calculateMockMonthlyBreakdown } from './mockMonthlyBreakdown.js';
import { DEFAULT_CURRENCY } from '../i18n/currencyPreference.js';
export const MOCK_REFERENCE_DATE = '2026-12-15T00:00:00.000Z';
export const MOCK_EXCHANGE_RATE = 3.65;
export const MOCK_CURRENT_USER_ID = '674f1a2b3c4d5e6f7a8b9c01';
export const MOCK_NOTIFICATION_TESTER_ID = '674f1a2b3c4d5e6f7a8b9cff';
export const MOCK_NOTIFICATION_TESTER_EMAIL = 'notif.tester@watchdog.test';
export const MOCK_NOTIFICATION_TESTER_PASSWORD = 'Password123!';

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const toSubscriptionListItem = (subscription) => {
    const { participants: _participants, ...listItem } = subscription;
    return listItem;
};

export const computeMockSubscriptionsSummary = (
    subscriptions,
    referenceDate = MOCK_REFERENCE_DATE,
    exchangeRate = MOCK_EXCHANGE_RATE,
    userId = MOCK_CURRENT_USER_ID
) => {
    const counts = {
        active: 0,
        trial: 0,
        introductory: 0,
        canceled: 0
    };
    let totalExpectedILS = 0;
    let paidThroughTodayILS = 0;
    let remainingThisMonthILS = 0;

    for (const sub of subscriptions) {
        const breakdown = calculateMockMonthlyBreakdown(
        sub, userId, referenceDate, exchangeRate
    );
    totalExpectedILS += breakdown.totalExpectedILS;
    paidThroughTodayILS += breakdown.paidThroughTodayILS;
    remainingThisMonthILS += breakdown.remainingThisMonthILS;
        if (sub.status === 'Active') counts.active += 1;
        else if (sub.status === 'Trial') counts.trial += 1;
        else if (sub.status === 'Introductory') counts.introductory += 1;
        else if (sub.status === 'Canceled') counts.canceled += 1;
    }

    return {
    monthStart: new Date(Date.UTC(
        new Date(referenceDate).getUTCFullYear(),
        new Date(referenceDate).getUTCMonth(), 1
    )).toISOString().slice(0, 10),
    monthEnd: new Date(Date.UTC(
        new Date(referenceDate).getUTCFullYear(),
        new Date(referenceDate).getUTCMonth() + 1, 0
    )).toISOString().slice(0, 10),
    asOfDate: new Date(referenceDate).toISOString().slice(0, 10),
    paidThroughTodayILS: Math.round(paidThroughTodayILS * 100) / 100,
    remainingThisMonthILS: Math.round(remainingThisMonthILS * 100) / 100,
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
        subscriptions: mockSubscriptionDetails.map(sub => {
        const monthlyBreakdown = calculateMockMonthlyBreakdown(
            sub, MOCK_CURRENT_USER_ID,
            MOCK_REFERENCE_DATE, MOCK_EXCHANGE_RATE
        );
        return toSubscriptionListItem({
            ...sub,
            monthlyBreakdown,
            currentMonthExpectedILS: monthlyBreakdown.totalExpectedILS
        });
    })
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
            preferredCurrency: DEFAULT_CURRENCY,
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
                canNavigate: true,
                emailSent: true,
                isRead: false,
                createdAt: '2026-12-15T09:00:00.000Z'
            },
            {
                _id: '674f40001122334455667701',
                type: 'SharedInvite',
                title: 'Shared subscription invitation',
                message: 'Dana Cohen invited you to join YouTube Premium.',
                relatedEntityId: mockPendingSubscription._id,
                relatedEntityType: 'Subscription',
                canNavigate: true,
                emailSent: true,
                isRead: false,
                createdAt: '2026-12-15T09:00:00.000Z'
            },
            {
                _id: '674f40001122334455667712',
                type: 'OfferEnding',
                title: 'Free trial ending soon',
                message: 'Your Apple TV+ trial ends on December 31, 2026. The regular price is ILS 34.90 per month.',
                relatedEntityId: '674f20001122334455667792',
                relatedEntityType: 'Subscription',
                canNavigate: true,
                emailSent: true,
                isRead: true,
                createdAt: '2026-12-14T18:30:00.000Z'
            },
            {
                _id: '674f40001122334455667713',
                type: 'WarrantyExpiring',
                title: 'Warranty expiring soon',
                message: 'Your MacBook Pro warranty expires on December 28, 2026.',
                relatedEntityId: '674f30001122334455667701',
                relatedEntityType: 'Product',
                canNavigate: true,
                emailSent: false,
                isRead: true,
                createdAt: '2026-12-13T08:00:00.000Z'
            }
        ]
    },
    meta: {
        totalCount: 4
    }
};

const getRelativeUtcDate = (daysOffset, hour = 0) => {
    const date = new Date();
    date.setUTCHours(hour, 0, 0, 0);
    date.setUTCDate(date.getUTCDate() + daysOffset);
    return date.toISOString();
};

const formatContractDate = (isoDate) => {
    const [year, month, day] = isoDate.slice(0, 10).split('-');
    return `${day}/${month}/${year}`;
};

const testerTomorrow = getRelativeUtcDate(1);
const testerThirtyDays = getRelativeUtcDate(30);
const testerBillingDate = formatContractDate(testerTomorrow);
const testerOfferEndDate = formatContractDate(testerTomorrow);
const testerWarrantyTomorrowDate = formatContractDate(testerTomorrow);
const testerWarrantyThirtyDayDate = formatContractDate(testerThirtyDays);

export const mockNotificationTesterUser = {
    _id: MOCK_NOTIFICATION_TESTER_ID,
    name: 'Nora Test',
    email: MOCK_NOTIFICATION_TESTER_EMAIL,
    pendingEmail: null,
    emailNotificationsEnabled: true,
    createdAt: getRelativeUtcDate(-120, 8),
    updatedAt: getRelativeUtcDate(-1, 10),
};

const testerOwnerParticipant = {
    userId: MOCK_NOTIFICATION_TESTER_ID,
    name: mockNotificationTesterUser.name,
    email: MOCK_NOTIFICATION_TESTER_EMAIL,
    isOwner: true,
    invitationStatus: 'Accepted',
    paymentStatus: 'Paid',
    paidAt: getRelativeUtcDate(-2, 9),
    shareAmount: 44.95,
};

export const mockNotificationTesterSubscriptionDetails = [
    {
        _id: '674f20001122334455667801',
        ownerUserId: MOCK_NOTIFICATION_TESTER_ID,
        name: 'Cloud Storage Pro',
        category: 'Cloud',
        icon: 'cloud',
        price: 24.90,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        originalBillingDate: getRelativeUtcDate(-60),
        nextBillingDate: testerTomorrow,
        status: 'Active',
        offer: null,
        participants: [],
        isShared: false,
        isOwner: true,
        acceptedParticipantsCount: 0,
        totalActivePrice: 24.90,
        personalShare: 24.90,
        personalShareILS: 24.90,
        currentMonthExpectedILS: 24.90,
        canceledAt: null,
        createdAt: getRelativeUtcDate(-60, 9),
    },
    {
        _id: '674f20001122334455667802',
        ownerUserId: MOCK_NOTIFICATION_TESTER_ID,
        name: 'Design Suite Trial',
        category: 'Software',
        icon: 'design',
        price: 79.90,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        originalBillingDate: getRelativeUtcDate(-13),
        nextBillingDate: testerTomorrow,
        status: 'Trial',
        offer: {
            type: 'freeTrial',
            startDate: getRelativeUtcDate(-13),
            endDate: testerTomorrow,
            price: 0,
            currency: 'ILS',
            frequency: 'monthly',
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
        createdAt: getRelativeUtcDate(-13, 11),
    },
    {
        _id: '674f20001122334455667803',
        ownerUserId: MOCK_NOTIFICATION_TESTER_ID,
        name: 'Notification Lab Family',
        category: 'Streaming',
        icon: 'streaming',
        price: 89.90,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        originalBillingDate: getRelativeUtcDate(-45),
        nextBillingDate: getRelativeUtcDate(14),
        status: 'Active',
        offer: null,
        participants: [
            testerOwnerParticipant,
            {
                userId: '674f1a2b3c4d5e6f7a8b9c02',
                name: 'Dana Cohen',
                email: 'dana@example.com',
                isOwner: false,
                invitationStatus: 'Accepted',
                paymentStatus: 'Paid',
                paidAt: getRelativeUtcDate(-1, 12),
                shareAmount: 44.95,
            },
            {
                userId: '674f1a2b3c4d5e6f7a8b9c03',
                name: 'Noa Levi',
                email: 'noa@example.com',
                isOwner: false,
                invitationStatus: 'Pending',
                paymentStatus: 'Unpaid',
                paidAt: null,
                shareAmount: 0,
            },
        ],
        isShared: true,
        isOwner: true,
        acceptedParticipantsCount: 2,
        totalActivePrice: 89.90,
        personalShare: 44.95,
        personalShareILS: 44.95,
        currentMonthExpectedILS: 44.95,
        canceledAt: null,
        createdAt: getRelativeUtcDate(-45, 10),
    },
    {
        _id: '674f20001122334455667804',
        ownerUserId: '674f1a2b3c4d5e6f7a8b9c02',
        name: 'Team Music Plan',
        category: 'Music',
        icon: 'music',
        price: 59.90,
        currency: 'ILS',
        frequency: 'monthly',
        installmentsCount: 1,
        originalBillingDate: getRelativeUtcDate(-90),
        nextBillingDate: getRelativeUtcDate(10),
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
                paidAt: getRelativeUtcDate(-3, 10),
                shareAmount: 29.95,
            },
            {
                userId: MOCK_NOTIFICATION_TESTER_ID,
                name: mockNotificationTesterUser.name,
                email: MOCK_NOTIFICATION_TESTER_EMAIL,
                isOwner: false,
                invitationStatus: 'Accepted',
                paymentStatus: 'Unpaid',
                paidAt: null,
                shareAmount: 29.95,
            },
        ],
        isShared: true,
        isOwner: false,
        acceptedParticipantsCount: 2,
        totalActivePrice: 59.90,
        personalShare: 29.95,
        personalShareILS: 29.95,
        currentMonthExpectedILS: 29.95,
        canceledAt: null,
        createdAt: getRelativeUtcDate(-90, 8),
    },
];

export const mockNotificationTesterPendingSubscription = {
    _id: '674f20001122334455667805',
    ownerUserId: '674f1a2b3c4d5e6f7a8b9c02',
    name: 'Family Video Plan',
    category: 'Streaming',
    icon: 'video',
    price: 49.90,
    currency: 'ILS',
    frequency: 'monthly',
    installmentsCount: 1,
    originalBillingDate: getRelativeUtcDate(-20),
    nextBillingDate: getRelativeUtcDate(11),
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
            paidAt: getRelativeUtcDate(-2, 11),
            shareAmount: 49.90,
        },
        {
            userId: MOCK_NOTIFICATION_TESTER_ID,
            name: mockNotificationTesterUser.name,
            email: MOCK_NOTIFICATION_TESTER_EMAIL,
            isOwner: false,
            invitationStatus: 'Pending',
            paymentStatus: 'Unpaid',
            paidAt: null,
            shareAmount: 0,
        },
    ],
    isShared: true,
    isOwner: false,
    acceptedParticipantsCount: 1,
    totalActivePrice: 49.90,
    personalShare: 0,
    personalShareILS: 0,
    currentMonthExpectedILS: 0,
    canceledAt: null,
    createdAt: getRelativeUtcDate(-20, 8),
};

export const mockNotificationTesterProducts = [
    {
        _id: '674f30001122334455667801',
        userId: MOCK_NOTIFICATION_TESTER_ID,
        name: 'Noise-Canceling Headphones',
        purchaseDate: getRelativeUtcDate(-364),
        warrantyEndDate: testerTomorrow,
        storeName: 'Audio Center',
        notes: 'Two-year manufacturer warranty',
        documentsCount: 0,
        thumbnailUrl: null,
        daysUntilExpiration: 1,
        isWarrantyExpired: false,
        documents: [],
        createdAt: getRelativeUtcDate(-364, 13),
        updatedAt: getRelativeUtcDate(-30, 9),
    },
    {
        _id: '674f30001122334455667802',
        userId: MOCK_NOTIFICATION_TESTER_ID,
        name: 'Smart Home Hub',
        purchaseDate: getRelativeUtcDate(-335),
        warrantyEndDate: testerThirtyDays,
        storeName: 'Tech Market',
        notes: 'Receipt stored offline',
        documentsCount: 0,
        thumbnailUrl: null,
        daysUntilExpiration: 30,
        isWarrantyExpired: false,
        documents: [],
        createdAt: getRelativeUtcDate(-335, 15),
        updatedAt: getRelativeUtcDate(-10, 10),
    },
];

const testerSharedSubscriptionId = '674f20001122334455667803';
const testerRemovedSubscriptionId = '674f20001122334455667806';

export const mockNotificationTesterNotifications = [
    {
        _id: '674f40001122334455667801',
        type: 'SubscriptionBilling',
        title: 'Upcoming subscription billing',
        message: `Cloud Storage Pro will be billed tomorrow (${testerBillingDate}): ILS 24.90`,
        relatedEntityId: '674f20001122334455667801',
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: true,
        isRead: false,
        createdAt: getRelativeUtcDate(0, 8),
    },
    {
        _id: '674f40001122334455667802',
        type: 'OfferEnding',
        title: 'Offer ends tomorrow: Design Suite Trial',
        message: `The offer for Design Suite Trial ends tomorrow (${testerOfferEndDate}). The subscription will then be billed at the regular rate (ILS 79.9).`,
        relatedEntityId: '674f20001122334455667802',
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: true,
        isRead: false,
        createdAt: getRelativeUtcDate(0, 7),
    },
    {
        _id: '674f40001122334455667803',
        type: 'WarrantyExpiring',
        title: 'Warranty expires tomorrow: Noise-Canceling Headphones',
        message: `The warranty for Noise-Canceling Headphones expires tomorrow (${testerWarrantyTomorrowDate}).`,
        relatedEntityId: '674f30001122334455667801',
        relatedEntityType: 'Product',
        canNavigate: true,
        emailSent: true,
        isRead: false,
        createdAt: getRelativeUtcDate(-1, 16),
    },
    {
        _id: '674f40001122334455667804',
        type: 'WarrantyExpiring',
        title: 'Warranty expires in 30 days: Smart Home Hub',
        message: `The warranty for Smart Home Hub expires in 30 days (${testerWarrantyThirtyDayDate}).`,
        relatedEntityId: '674f30001122334455667802',
        relatedEntityType: 'Product',
        canNavigate: true,
        emailSent: false,
        isRead: true,
        createdAt: getRelativeUtcDate(-1, 14),
    },
    {
        _id: '674f40001122334455667805',
        type: 'SharedInvite',
        title: 'Shared subscription invitation',
        message: 'You have been invited to join the shared subscription Family Video Plan.',
        relatedEntityId: mockNotificationTesterPendingSubscription._id,
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: true,
        isRead: false,
        createdAt: getRelativeUtcDate(-1, 12),
    },
    {
        _id: '674f40001122334455667806',
        type: 'SharedUpdate',
        title: 'Invitation accepted',
        message: 'Dana Cohen has accepted your invitation to Notification Lab Family.',
        relatedEntityId: testerSharedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: true,
        isRead: false,
        createdAt: getRelativeUtcDate(-2, 18),
    },
    {
        _id: '674f40001122334455667807',
        type: 'SharedUpdate',
        title: 'Invitation declined',
        message: 'Roy Mizrahi has declined your invitation to Notification Lab Family.',
        relatedEntityId: testerSharedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: false,
        isRead: true,
        createdAt: getRelativeUtcDate(-2, 15),
    },
    {
        _id: '674f40001122334455667808',
        type: 'SharedUpdate',
        title: 'Participant left subscription',
        message: 'Roy Mizrahi has left the shared subscription Notification Lab Family. Your share has been recalculated.',
        relatedEntityId: testerSharedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: true,
        isRead: true,
        createdAt: getRelativeUtcDate(-3, 13),
    },
    {
        _id: '674f40001122334455667809',
        type: 'SharedUpdate',
        title: 'Payment status updated',
        message: 'dana@example.com marked their share as paid for Notification Lab Family.',
        relatedEntityId: testerSharedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: false,
        isRead: false,
        createdAt: getRelativeUtcDate(-3, 9),
    },
    {
        _id: '674f40001122334455667810',
        type: 'SharedUpdate',
        title: 'Shared subscription updated',
        message: 'The details of the shared subscription Notification Lab Family have been updated.',
        relatedEntityId: testerSharedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: true,
        emailSent: true,
        isRead: true,
        createdAt: getRelativeUtcDate(-4, 17),
    },
    {
        _id: '674f40001122334455667811',
        type: 'SharedUpdate',
        title: 'Removed from shared subscription',
        message: 'You have been removed from the shared subscription Archived Sports Plan.',
        relatedEntityId: testerRemovedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: false,
        emailSent: false,
        isRead: true,
        createdAt: getRelativeUtcDate(-5, 11),
    },
    {
        _id: '674f40001122334455667812',
        type: 'SharedUpdate',
        title: 'Shared subscription canceled',
        message: 'The shared subscription Archived Sports Plan has been canceled by its owner.',
        relatedEntityId: testerRemovedSubscriptionId,
        relatedEntityType: 'Subscription',
        canNavigate: false,
        emailSent: true,
        isRead: true,
        createdAt: getRelativeUtcDate(-6, 10),
    },
];
