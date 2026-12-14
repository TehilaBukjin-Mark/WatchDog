import {
    MOCK_REFERENCE_DATE,
    MOCK_EXCHANGE_RATE,
    MOCK_CURRENT_USER_ID,
    mockSubscriptionDetails,
    toSubscriptionListItem,
    computeMockSubscriptionsSummary,
    mockProductsResponse,
    mockNotificationsResponse,
    mockUserResponse
} from './mockData.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MOCK_SUB_STATE_KEY = 'watchdog_mock_sub_state';

let subscriptionsStore = structuredClone(mockSubscriptionDetails);
let mockSubscriptionState = 'populated'; // 'populated' | 'empty' | 'error'

const round2 = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const delay = (ms = 200) =>
    new Promise((resolve) => {
        setTimeout(resolve, ms);
    });

const createMockError = (status, code, message) => ({
    success: false,
    status,
    error: {
        code,
        message,
        details: []
    }
});

const getEffectiveMockState = () => {
    if (typeof localStorage !== 'undefined') {
        const stored = localStorage.getItem(MOCK_SUB_STATE_KEY);
        if (stored === 'empty' || stored === 'error' || stored === 'populated') {
            return stored;
        }
    }
    return mockSubscriptionState;
};

export const setMockSubscriptionState = (state) => {
    if (!['populated', 'empty', 'error'].includes(state)) {
        throw new Error(`Invalid mock subscription state: ${state}`);
    }
    mockSubscriptionState = state;
};

const normalizeMockOffer = (offer, payload) => {
    if (!offer) {
        return { normalizedOffer: null, status: 'Active' };
    }

    const startDate = offer.startDate || payload.originalBillingDate;
    const endDate =
        offer.endDate ||
        new Date(
            new Date(startDate).getTime() + Number(offer.durationDays || 14) * MS_PER_DAY
        ).toISOString();

    if (new Date(endDate).getTime() < new Date(startDate).getTime()) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Offer end date must be on or after start date'
        );
    }

    if (offer.type === 'freeTrial') {
        return {
            status: 'Trial',
            normalizedOffer: {
                type: 'freeTrial',
                startDate,
                endDate,
                price: 0,
                currency: offer.currency || payload.currency,
                frequency: offer.frequency || payload.frequency || 'monthly'
            }
        };
    }

    return {
        status: 'Introductory',
        normalizedOffer: {
            type: 'introductoryPrice',
            startDate,
            endDate,
            price: Number(offer.price ?? 0),
            currency: offer.currency || payload.currency,
            frequency: offer.frequency || payload.frequency || 'monthly'
        }
    };
};

const buildMockSubscriptionRecord = (payload, existing = null) => {
    const price = Number(payload.price ?? existing?.price ?? 0);
    if (!Number.isFinite(price) || price < 0) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Price must be non-negative');
    }

    const currency = payload.currency ?? existing?.currency ?? 'ILS';
    const frequency = payload.frequency ?? existing?.frequency ?? 'monthly';
    const installmentsCount = Number(
        payload.installmentsCount ?? existing?.installmentsCount ?? 1
    );

    if (!Number.isInteger(installmentsCount) || installmentsCount < 1) {
        throw createMockError(400, 'VALIDATION_ERROR', 'installmentsCount must be >= 1');
    }
    if (installmentsCount > 1 && frequency !== 'yearly') {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Installments are supported only for yearly subscriptions'
        );
    }
    if (frequency === 'yearly' && installmentsCount > 12) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Yearly installments cannot exceed 12'
        );
    }

    const originalBillingDate =
        payload.originalBillingDate ?? existing?.originalBillingDate ?? MOCK_REFERENCE_DATE;

    const hasOfferField = Object.prototype.hasOwnProperty.call(payload, 'offer');
    const offerInput = hasOfferField ? payload.offer : existing?.offer ?? null;
    const { normalizedOffer, status } =
        existing?.status === 'Canceled'
            ? { normalizedOffer: existing.offer, status: 'Canceled' }
            : normalizeMockOffer(offerInput, {
                  originalBillingDate,
                  currency,
                  frequency
              });

    const totalActivePrice =
        status === 'Trial'
            ? 0
            : status === 'Introductory' && normalizedOffer
              ? round2(normalizedOffer.price)
              : round2(price);

    let participants = existing?.participants ? structuredClone(existing.participants) : [];
    if (!existing && Array.isArray(payload.participantEmails) && payload.participantEmails.length > 0) {
        participants = [
            {
                userId: MOCK_CURRENT_USER_ID,
                name: 'Ayala Biton',
                email: 'ayala@example.com',
                isOwner: true,
                invitationStatus: 'Accepted',
                paymentStatus: 'Unpaid',
                paidAt: null,
                shareAmount: totalActivePrice
            },
            ...payload.participantEmails.map((email) => ({
                userId: null,
                name: null,
                email: email.trim().toLowerCase(),
                isOwner: false,
                invitationStatus: 'Pending',
                paymentStatus: 'Unpaid',
                paidAt: null,
                shareAmount: 0
            }))
        ];
    }

    const isShared = participants.length > 0;
    const acceptedCount = isShared
        ? participants.filter((p) => p.userId != null && p.invitationStatus === 'Accepted').length
        : 0;

    const personalShare =
        isShared && acceptedCount > 0
            ? round2(totalActivePrice / acceptedCount)
            : totalActivePrice;

    const activeCurrency = normalizedOffer?.currency || currency;
    const activeFrequency = normalizedOffer?.frequency || frequency;
    const personalShareILS =
        activeCurrency === 'USD'
            ? round2(personalShare * MOCK_EXCHANGE_RATE)
            : round2(personalShare);

    let currentMonthExpectedILS = 0;
    if (status !== 'Canceled' && status !== 'Trial' && personalShareILS > 0) {
        if (activeFrequency === 'yearly' && installmentsCount > 1) {
            currentMonthExpectedILS = round2(personalShareILS / installmentsCount);
        } else {
            currentMonthExpectedILS = personalShareILS;
        }
    }

    return {
        _id: existing?._id || `674f2000${Date.now()}`,
        ownerUserId: existing?.ownerUserId || MOCK_CURRENT_USER_ID,
        name: (payload.name ?? existing?.name ?? '').trim(),
        category: payload.category ?? existing?.category ?? 'Other',
        icon: payload.icon ?? existing?.icon ?? null,
        price,
        currency,
        frequency,
        installmentsCount,
        originalBillingDate,
        nextBillingDate:
            status === 'Trial' && normalizedOffer?.endDate
                ? normalizedOffer.endDate
                : originalBillingDate,
        status,
        offer: normalizedOffer,
        participants,
        isShared,
        isOwner: existing ? Boolean(existing.isOwner) : true,
        acceptedParticipantsCount: acceptedCount,
        totalActivePrice,
        personalShare,
        personalShareILS,
        currentMonthExpectedILS,
        canceledAt: existing?.canceledAt ?? null,
        createdAt: existing?.createdAt ?? MOCK_REFERENCE_DATE
    };
};

export const resetMockStore = () => {
    subscriptionsStore = structuredClone(mockSubscriptionDetails);
    mockSubscriptionState = 'populated';
};

const staticGetResponses = {
    '/products': mockProductsResponse,
    '/notifications': mockNotificationsResponse,
    '/users/me': mockUserResponse
};

const mockClient = {
    async get(url, config = {}) {
        await delay();

        if (url === '/subscriptions') {
            const state = getEffectiveMockState();
            if (state === 'error') {
                throw createMockError(
                    500,
                    'INTERNAL_SERVER_ERROR',
                    'Simulated server error loading subscriptions'
                );
            }
            if (state === 'empty') {
                return {
                    success: true,
                    data: { subscriptions: [] },
                    meta: { summary: computeMockSubscriptionsSummary([]) }
                };
            }

            let subscriptions = structuredClone(subscriptionsStore);
            const params = config?.params || {};
            if (params.status) {
                subscriptions = subscriptions.filter((s) => s.status === params.status);
            }
            if (params.category) {
                subscriptions = subscriptions.filter((s) => s.category === params.category);
            }
            if (params.search && typeof params.search === 'string') {
                const q = params.search.trim().toLowerCase();
                if (q) {
                    subscriptions = subscriptions.filter((s) =>
                        s.name.toLowerCase().includes(q)
                    );
                }
            }

            return {
                success: true,
                data: {
                    subscriptions: subscriptions.map(toSubscriptionListItem)
                },
                meta: {
                    summary: computeMockSubscriptionsSummary(subscriptions)
                }
            };
        }

        const subIdMatch = url.match(/^\/subscriptions\/([^/]+)$/);
        if (subIdMatch) {
            const found = subscriptionsStore.find((s) => s._id === subIdMatch[1]);
            if (!found) {
                throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
            }
            return {
                success: true,
                data: structuredClone(found)
            };
        }

        if (!Object.hasOwn(staticGetResponses, url)) {
            throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Mock endpoint not found');
        }

        return structuredClone(staticGetResponses[url]);
    },

    async post(url, payload) {
        await delay();

        if (url === '/subscriptions') {
            if (!payload?.name?.trim()) {
                throw createMockError(400, 'VALIDATION_ERROR', 'Subscription name is required');
            }
            const created = buildMockSubscriptionRecord(payload, null);
            subscriptionsStore = [created, ...subscriptionsStore];
            return {
                success: true,
                data: structuredClone(created)
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Mock POST endpoint not found');
    },

    async put(url, payload) {
        await delay();

        const subIdMatch = url.match(/^\/subscriptions\/([^/]+)$/);
        if (subIdMatch) {
            const idx = subscriptionsStore.findIndex((s) => s._id === subIdMatch[1]);
            if (idx === -1) {
                throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
            }
            if (!subscriptionsStore[idx].isOwner) {
                throw createMockError(
                    403,
                    'NOT_SUBSCRIPTION_OWNER',
                    'Only the subscription owner can edit this subscription'
                );
            }
            if (subscriptionsStore[idx].status === 'Canceled') {
                throw createMockError(
                    400,
                    'BUSINESS_RULE_VIOLATION',
                    'Cannot edit a canceled subscription'
                );
            }
            const updated = buildMockSubscriptionRecord(payload, subscriptionsStore[idx]);
            subscriptionsStore[idx] = updated;
            return {
                success: true,
                data: structuredClone(updated)
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Mock PUT endpoint not found');
    },

    async patch(url) {
        await delay();

        const cancelMatch = url.match(/^\/subscriptions\/([^/]+)\/cancel$/);
        if (cancelMatch) {
            const idx = subscriptionsStore.findIndex((s) => s._id === cancelMatch[1]);
            if (idx === -1) {
                throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
            }
            if (!subscriptionsStore[idx].isOwner) {
                throw createMockError(
                    403,
                    'NOT_SUBSCRIPTION_OWNER',
                    'Only the subscription owner can cancel this subscription'
                );
            }
            if (subscriptionsStore[idx].status === 'Canceled') {
                throw createMockError(
                    400,
                    'BUSINESS_RULE_VIOLATION',
                    'Subscription is already canceled'
                );
            }
            const canceled = {
                ...subscriptionsStore[idx],
                status: 'Canceled',
                canceledAt: MOCK_REFERENCE_DATE,
                currentMonthExpectedILS: 0
            };
            subscriptionsStore[idx] = canceled;
            return {
                success: true,
                data: structuredClone(canceled)
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Mock PATCH endpoint not found');
    },

    async delete(url) {
        await delay();

        const subIdMatch = url.match(/^\/subscriptions\/([^/]+)$/);
        if (subIdMatch) {
            const idx = subscriptionsStore.findIndex((s) => s._id === subIdMatch[1]);
            if (idx === -1) {
                throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
            }
            if (!subscriptionsStore[idx].isOwner) {
                throw createMockError(
                    403,
                    'NOT_SUBSCRIPTION_OWNER',
                    'Only the subscription owner can delete this subscription'
                );
            }
            subscriptionsStore.splice(idx, 1);
            return {
                success: true,
                message: 'המנוי נמחק בהצלחה'
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Mock DELETE endpoint not found');
    }
};

export default mockClient;