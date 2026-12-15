import {
    MOCK_REFERENCE_DATE,
    MOCK_EXCHANGE_RATE,
    MOCK_CURRENT_USER_ID,
    mockSubscriptionDetails,
    mockPendingSubscription,
    toSubscriptionListItem,
    computeMockSubscriptionsSummary,
    mockProductsResponse,
    mockNotificationsResponse,
    mockUserResponse
} from './mockData.js';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MOCK_SUB_STATE_KEY = 'watchdog_mock_sub_state';

const VALID_CATEGORIES = [
    'Streaming',
    'Music',
    'Cloud',
    'Software',
    'Fitness',
    'Gaming',
    'News',
    'Other'
];
const VALID_FREQUENCIES = ['daily', 'weekly', 'monthly', 'yearly', 'biennial'];
const VALID_CURRENCIES = ['ILS', 'USD'];
const MAX_YEARLY_INSTALLMENTS = 12;

let subscriptionsStore = structuredClone([...mockSubscriptionDetails, mockPendingSubscription]);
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

const toValidDate = (value, fieldName = 'date') => {
    if (value === null || value === undefined || value === '') {
        throw createMockError(400, 'VALIDATION_ERROR', `Invalid date in field ${fieldName}`);
    }
    const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        throw createMockError(400, 'VALIDATION_ERROR', `Invalid date in field ${fieldName}`);
    }
    return parsed;
};

const getUtcDayStart = (date) =>
    new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

/**
 * Matches Backend Issue 3.1 calculateNextBillingDate:
 * Advances one cycle from referenceDate while preserving originalBillingDate's day-of-month anchor.
 */
const calculateNextBillingDate = (originalBillingDate, frequency, referenceDate) => {
    if (!VALID_FREQUENCIES.includes(frequency)) {
        throw createMockError(400, 'VALIDATION_ERROR', `Invalid billing frequency: ${frequency}`);
    }

    const anchor = toValidDate(originalBillingDate, 'originalBillingDate');
    const target = toValidDate(referenceDate, 'referenceDate');
    const anchorDay = anchor.getUTCDate();

    if (frequency === 'daily') {
        return new Date(
            Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate() + 1)
        );
    }

    if (frequency === 'weekly') {
        return new Date(
            Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate() + 7)
        );
    }

    if (frequency === 'monthly') {
        const nextMonth = target.getUTCMonth() + 1;
        const year = target.getUTCFullYear() + Math.floor(nextMonth / 12);
        const month = nextMonth % 12;
        const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDayOfTargetMonth)));
    }

    if (frequency === 'yearly') {
        const year = target.getUTCFullYear() + 1;
        const month = anchor.getUTCMonth();
        const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDayOfTargetMonth)));
    }

    // biennial (every 2 years)
    const year = target.getUTCFullYear() + 2;
    const month = anchor.getUTCMonth();
    const lastDayOfTargetMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    return new Date(Date.UTC(year, month, Math.min(anchorDay, lastDayOfTargetMonth)));
};

/**
 * Matches Backend Issue 3.1 computeInitialNextBillingDate:
 * Returns future originalBillingDate day start, or advances cycle-by-cycle until strictly after referenceDate.
 */
const computeInitialNextBillingDate = (
    originalBillingDate,
    frequency,
    referenceDate = MOCK_REFERENCE_DATE
) => {
    const anchorDayStart = getUtcDayStart(
        toValidDate(originalBillingDate, 'originalBillingDate')
    );
    const todayDayStart = getUtcDayStart(toValidDate(referenceDate, 'referenceDate'));

    if (anchorDayStart.getTime() > todayDayStart.getTime()) {
        return anchorDayStart;
    }

    let candidate = anchorDayStart;
    while (candidate.getTime() <= todayDayStart.getTime()) {
        candidate = calculateNextBillingDate(anchorDayStart, frequency, candidate);
    }
    return candidate;
};

/**
 * Matches Backend Issue 3.1 getActiveBillingTerms:
 * Resolves active { price, currency, frequency } at targetDate considering offer start/end boundaries.
 */
const getActiveBillingTerms = (subscription, targetDate = MOCK_REFERENCE_DATE) => {
    const target = toValidDate(targetDate, 'targetDate');
    const regularTerms = {
        price: subscription.price,
        currency: subscription.currency,
        frequency: subscription.frequency
    };

    const offer = subscription.offer;
    if (!offer) {
        return regularTerms;
    }

    const offerStart = offer.startDate ? toValidDate(offer.startDate, 'offer.startDate') : null;
    if (offerStart && target.getTime() < offerStart.getTime()) {
        return regularTerms;
    }

    const offerEnd = offer.endDate ? toValidDate(offer.endDate, 'offer.endDate') : null;
    const isOfferExpired = offerEnd && target.getTime() > offerEnd.getTime();
    if (isOfferExpired) {
        return regularTerms;
    }

    if (subscription.status === 'Trial' || offer.type === 'freeTrial') {
        return {
            price: 0,
            currency: offer.currency || subscription.currency,
            frequency: offer.frequency || subscription.frequency
        };
    }

    if (subscription.status === 'Introductory' || offer.type === 'introductoryPrice') {
        return {
            price: offer.price != null ? offer.price : subscription.price,
            currency: offer.currency || subscription.currency,
            frequency: offer.frequency || subscription.frequency
        };
    }

    return regularTerms;
};

const countOccurrencesInCurrentMonth = (subscription, frequency, referenceDate) => {
    const now = toValidDate(referenceDate, 'referenceDate');
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth();
    const monthStart = new Date(Date.UTC(year, month, 1));
    const monthEnd = new Date(Date.UTC(year, month + 1, 0, 23, 59, 59, 999));

    if (frequency === 'daily') {
        const start = getUtcDayStart(
            new Date(
                Math.max(
                    monthStart.getTime(),
                    getUtcDayStart(new Date(subscription.originalBillingDate)).getTime()
                )
            )
        );
        if (start.getTime() > monthEnd.getTime()) {
            return 0;
        }
        const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        return daysInMonth - start.getUTCDate() + 1;
    }

    if (frequency === 'weekly') {
        let cursor = getUtcDayStart(new Date(subscription.nextBillingDate));
        const originalStart = getUtcDayStart(new Date(subscription.originalBillingDate));

        while (cursor.getTime() - 7 * MS_PER_DAY >= monthStart.getTime()) {
            const prev = new Date(cursor.getTime() - 7 * MS_PER_DAY);
            if (prev.getTime() < originalStart.getTime()) {
                break;
            }
            cursor = prev;
        }

        let count = 0;
        while (cursor.getTime() <= monthEnd.getTime()) {
            if (cursor.getTime() >= monthStart.getTime()) {
                count += 1;
            }
            cursor = new Date(cursor.getTime() + 7 * MS_PER_DAY);
        }
        return count;
    }

    return 0;
};

/**
 * Matches Backend Issue 3.1 calculateCurrentMonthExpectedILS.
 */
const calculateCurrentMonthExpectedILS = (
    subscription,
    activeTerms,
    personalShareILS,
    referenceDate = MOCK_REFERENCE_DATE
) => {
    if (subscription.status === 'Canceled' || personalShareILS <= 0) {
        return 0;
    }

    const now = toValidDate(referenceDate, 'referenceDate');
    const anchor = toValidDate(subscription.originalBillingDate, 'originalBillingDate');
    const monthsDiff =
        (now.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
        (now.getUTCMonth() - anchor.getUTCMonth());

    if (monthsDiff < 0) {
        return 0;
    }

    const frequency = activeTerms.frequency;
    const installmentsCount = subscription.installmentsCount || 1;

    if (frequency === 'monthly') {
        return round2(personalShareILS);
    }

    if (frequency === 'yearly' && installmentsCount > 1) {
        const monthInBillingYear = monthsDiff % 12;
        if (monthInBillingYear >= installmentsCount) {
            return 0;
        }
        return round2(personalShareILS / installmentsCount);
    }

    if (frequency === 'yearly' || frequency === 'biennial') {
        const nextBilling = new Date(subscription.nextBillingDate);
        const isDueThisMonth =
            nextBilling.getUTCFullYear() === now.getUTCFullYear() &&
            nextBilling.getUTCMonth() === now.getUTCMonth();
        return isDueThisMonth ? round2(personalShareILS) : 0;
    }

    if (frequency === 'daily' || frequency === 'weekly') {
        const occurrences = countOccurrencesInCurrentMonth(subscription, frequency, now);
        return round2(personalShareILS * occurrences);
    }

    return 0;
};

/**
 * Matches Backend Issue 1.4 / 3.2 calculateCostSplit:
 * Splits totalActivePrice among registered Accepted participants; Owner receives penny remainder.
 */
const calculateMockCostSplit = (totalActivePrice, participants) => {
    const totalCents = Math.round(Number(totalActivePrice || 0) * 100);
    const acceptedParticipants = participants.filter(
        (participant) =>
            participant.userId != null && participant.invitationStatus === 'Accepted'
    );
    const acceptedCount = acceptedParticipants.length;

    if (acceptedCount === 0) {
        return participants.map((participant) => ({
            ...participant,
            shareAmount: 0
        }));
    }

    const shareCents = Math.floor(totalCents / acceptedCount);
    const remainderCents = totalCents % acceptedCount;

    return participants.map((participant) => {
        const isEligible =
            participant.userId != null && participant.invitationStatus === 'Accepted';

        if (!isEligible) {
            return {
                ...participant,
                shareAmount: 0
            };
        }

        const participantCents = participant.isOwner
            ? shareCents + remainderCents
            : shareCents;

        return {
            ...participant,
            shareAmount: participantCents / 100
        };
    });
};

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

/**
 * Matches Backend Issue 3.1 normalizeAndValidateOffer:
 * Enforces valid offer type, start/end dates, required endDate or durationDays (no 14-day fallback),
 * valid currency/frequency, and non-negative price for introductoryPrice.
 */
const normalizeMockOffer = (offer, { originalBillingDate, currency, frequency }) => {
    if (offer === null || offer === undefined) {
        return { normalizedOffer: null, status: 'Active' };
    }

    if (typeof offer !== 'object' || Array.isArray(offer)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid offer object structure');
    }

    const { type } = offer;
    if (!['freeTrial', 'introductoryPrice'].includes(type)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid offer type');
    }

    const startDateObj =
        offer.startDate !== undefined && offer.startDate !== null
            ? toValidDate(offer.startDate, 'offer.startDate')
            : toValidDate(originalBillingDate, 'originalBillingDate');

    let endDateObj;
    if (offer.endDate !== undefined && offer.endDate !== null) {
        endDateObj = toValidDate(offer.endDate, 'offer.endDate');
    } else if (offer.durationDays !== undefined && offer.durationDays !== null) {
        const durationDays = Number(offer.durationDays);
        if (!Number.isInteger(durationDays) || durationDays < 1) {
            throw createMockError(
                400,
                'VALIDATION_ERROR',
                'durationDays must be a positive integer'
            );
        }
        endDateObj = new Date(startDateObj.getTime() + durationDays * MS_PER_DAY);
    } else {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Offer must include either endDate or durationDays'
        );
    }

    if (endDateObj.getTime() < startDateObj.getTime()) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Offer end date must be on or after start date'
        );
    }

    const offerCurrency = offer.currency || currency;
    if (!VALID_CURRENCIES.includes(offerCurrency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid offer currency');
    }

    const offerFrequency = offer.frequency || frequency;
    if (!VALID_FREQUENCIES.includes(offerFrequency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid offer frequency');
    }

    const startDate = startDateObj.toISOString();
    const endDate = endDateObj.toISOString();

    if (type === 'freeTrial') {
        return {
            status: 'Trial',
            normalizedOffer: {
                type: 'freeTrial',
                startDate,
                endDate,
                price: 0,
                currency: offerCurrency,
                frequency: offerFrequency
            }
        };
    }

    const introPrice = Number(offer.price);
    if (offer.price === null || offer.price === undefined || !Number.isFinite(introPrice) || introPrice < 0) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Introductory offer price must be a non-negative number'
        );
    }

    return {
        status: 'Introductory',
        normalizedOffer: {
            type: 'introductoryPrice',
            startDate,
            endDate,
            price: round2(introPrice),
            currency: offerCurrency,
            frequency: offerFrequency
        }
    };
};

const mockRegisteredUsers = new Map(
    mockSubscriptionDetails
        .flatMap((subscription) => subscription.participants)
        .filter((participant) => participant.userId != null)
        .map(({ userId, name, email }) => [
            email.toLowerCase(),
            { userId, name, email }
        ])
);

const createMockPendingParticipant = (email) => {
    const registeredUser = mockRegisteredUsers.get(email);

    return {
        userId: registeredUser?.userId ?? null,
        name: registeredUser?.name ?? null,
        email,
        isOwner: false,
        invitationStatus: 'Pending',
        paymentStatus: 'Unpaid',
        paidAt: null,
        shareAmount: 0
    };
};

const calculateMockParticipantFields = (
    subscription,
    rawParticipants,
    activeTerms,
    referenceNow
) => {
    const totalActivePrice = round2(activeTerms.price);
    const isShared = rawParticipants.length > 0;

    const participants = isShared
        ? calculateMockCostSplit(totalActivePrice, rawParticipants)
        : [];

    const acceptedParticipantsCount = participants.filter(
        (p) => p.userId != null && p.invitationStatus === 'Accepted'
    ).length;

    const currentParticipant = participants.find(
        (p) => p.userId != null && p.userId === MOCK_CURRENT_USER_ID
    );

    const personalShare = isShared
        ? round2(currentParticipant?.shareAmount ?? 0)
        : totalActivePrice;

    const personalShareILS =
        activeTerms.currency === 'USD'
            ? round2(personalShare * MOCK_EXCHANGE_RATE)
            : round2(personalShare);

    const currentMonthExpectedILS = calculateCurrentMonthExpectedILS(
        subscription,
        activeTerms,
        personalShareILS,
        referenceNow
    );

    return {
        participants,
        isShared,
        acceptedParticipantsCount,
        totalActivePrice,
        personalShare,
        personalShareILS,
        currentMonthExpectedILS
    };
};

const buildMockSubscriptionRecord = (payload, existing = null) => {
    const trimmedName = (payload.name ?? existing?.name ?? '').trim();
    if (!trimmedName) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Subscription name is required');
    }

    const category = payload.category ?? existing?.category ?? 'Other';
    if (!VALID_CATEGORIES.includes(category)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid subscription category');
    }

    const rawPrice = payload.price ?? existing?.price;
    const price = Number(rawPrice);
    if (rawPrice === null || rawPrice === undefined || !Number.isFinite(price) || price < 0) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Price must be non-negative');
    }

    const currency = payload.currency ?? existing?.currency ?? 'ILS';
    if (!VALID_CURRENCIES.includes(currency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid currency');
    }

    const frequency = payload.frequency ?? existing?.frequency ?? 'monthly';
    if (!VALID_FREQUENCIES.includes(frequency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid billing frequency');
    }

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
    if (frequency === 'yearly' && installmentsCount > MAX_YEARLY_INSTALLMENTS) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Yearly installments cannot exceed 12'
        );
    }

    const rawOriginalDate =
        payload.originalBillingDate ?? existing?.originalBillingDate ?? MOCK_REFERENCE_DATE;
    const parsedOriginalDate = toValidDate(rawOriginalDate, 'originalBillingDate');
    const originalBillingDate = parsedOriginalDate.toISOString();

    const hasOfferField = Object.prototype.hasOwnProperty.call(payload, 'offer');
    const offerInput = hasOfferField ? payload.offer : (existing?.offer ?? null);
    const { normalizedOffer, status } =
        existing?.status === 'Canceled'
            ? { normalizedOffer: existing.offer, status: 'Canceled' }
            : normalizeMockOffer(offerInput, {
                  originalBillingDate: parsedOriginalDate,
                  currency,
                  frequency
              });

    const referenceNow = toValidDate(MOCK_REFERENCE_DATE, 'MOCK_REFERENCE_DATE');
    const shouldRecomputeBilling =
        !existing ||
        payload.originalBillingDate !== undefined ||
        payload.frequency !== undefined ||
        hasOfferField;

    let nextBillingDate = existing?.nextBillingDate;
    if (shouldRecomputeBilling) {
        if (status === 'Trial' && normalizedOffer?.endDate) {
            const trialEndDay = getUtcDayStart(new Date(normalizedOffer.endDate));
            const todayDay = getUtcDayStart(referenceNow);
            nextBillingDate = (
                trialEndDay.getTime() > todayDay.getTime()
                    ? trialEndDay
                    : computeInitialNextBillingDate(parsedOriginalDate, frequency, referenceNow)
            ).toISOString();
        } else if (status === 'Introductory' && normalizedOffer) {
            nextBillingDate = computeInitialNextBillingDate(
                parsedOriginalDate,
                normalizedOffer.frequency || frequency,
                referenceNow
            ).toISOString();
        } else {
            nextBillingDate = computeInitialNextBillingDate(
                parsedOriginalDate,
                frequency,
                referenceNow
            ).toISOString();
        }
    }

    const draftSubscription = {
        price: round2(price),
        currency,
        frequency,
        installmentsCount,
        originalBillingDate,
        nextBillingDate,
        status,
        offer: normalizedOffer
    };

    const activeTerms = getActiveBillingTerms(draftSubscription, referenceNow);
    const totalActivePrice = round2(activeTerms.price);

    let rawParticipants = existing?.participants
        ? structuredClone(existing.participants)
        : [];
    if (!existing && Array.isArray(payload.participantEmails) && payload.participantEmails.length > 0) {
        const ownerEmail = 'ayala@example.com';
        const uniqueOtherEmails = [
            ...new Set(
                payload.participantEmails
                    .filter((email) => typeof email === 'string' && email.trim().length > 0)
                    .map((email) => email.trim().toLowerCase())
                    .filter((email) => email !== ownerEmail)
            )
        ];

        if (uniqueOtherEmails.length > 0) {
            rawParticipants = [
                {
                    userId: MOCK_CURRENT_USER_ID,
                    name: 'Ayala Biton',
                    email: ownerEmail,
                    isOwner: true,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                    shareAmount: totalActivePrice
                },
                ...uniqueOtherEmails.map((email) => ({
                    userId: null,
                    name: null,
                    email,
                    isOwner: false,
                    invitationStatus: 'Pending',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                    shareAmount: 0
                }))
            ];
        }
    }

    const participantFields = calculateMockParticipantFields(
        draftSubscription,
        rawParticipants,
        activeTerms,
        referenceNow
    );
    return {
        _id: existing?._id || `674f2000${Date.now()}`,
        ownerUserId: existing?.ownerUserId || MOCK_CURRENT_USER_ID,
        name: trimmedName,
        category,
        icon: payload.icon ?? existing?.icon ?? null,
        price: round2(price),
        currency,
        frequency,
        installmentsCount,
        originalBillingDate,
        nextBillingDate,
        status,
        offer: normalizedOffer,
        ...participantFields,
        isOwner: existing ? Boolean(existing.isOwner) : true,
        canceledAt: existing?.canceledAt ?? null,
        createdAt: existing?.createdAt ?? MOCK_REFERENCE_DATE
    };
};

export const resetMockStore = () => {
    subscriptionsStore = structuredClone([...mockSubscriptionDetails, mockPendingSubscription]);
    mockSubscriptionState = 'populated';
    if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(MOCK_SUB_STATE_KEY);
    }
};

const staticGetResponses = {
    '/products': mockProductsResponse,
    '/notifications': mockNotificationsResponse,
    '/users/me': mockUserResponse
};

const addMockParticipants = (id, emails) => {
    if (
        !Array.isArray(emails) ||
        emails.length === 0 ||
        emails.some(
            (email) =>
                typeof email !== 'string' ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        )
    ) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Valid participant emails are required'
        );
    }

    const index = subscriptionsStore.findIndex(
        (subscription) => subscription._id === id
    );

    if (index === -1) {
        throw createMockError(
            404,
            'RESOURCE_NOT_FOUND',
            'Subscription not found'
        );
    }

    const subscription = subscriptionsStore[index];

    if (!subscription.isOwner) {
        throw createMockError(
            403,
            'NOT_SUBSCRIPTION_OWNER',
            'Only the owner can invite participants'
        );
    }

    if (subscription.status === 'Canceled') {
        throw createMockError(
            400,
            'BUSINESS_RULE_VIOLATION',
            'Cannot invite participants to a canceled subscription'
        );
    }

    const ownerEmail = 'ayala@example.com';
    const normalizedEmails = [
        ...new Set(emails.map((email) => email.trim().toLowerCase()))
    ];

    const participants = structuredClone(subscription.participants);

    const existingEmails = new Set([
        ownerEmail,
        ...participants.map((participant) => participant.email.toLowerCase())
    ]);

    if (normalizedEmails.some((email) => existingEmails.has(email))) {
        throw createMockError(
            409,
            'PARTICIPANT_ALREADY_EXISTS',
            'Participant already exists'
        );
    }

    if (participants.length === 0) {
        participants.push({
            ...mockRegisteredUsers.get(ownerEmail),
            isOwner: true,
            invitationStatus: 'Accepted',
            paymentStatus: 'Unpaid',
            paidAt: null,
            shareAmount: subscription.totalActivePrice
        });
    }

    participants.push(
        ...normalizedEmails.map(createMockPendingParticipant)
    );

    const referenceNow = new Date(MOCK_REFERENCE_DATE);
    const activeTerms = getActiveBillingTerms(
        subscription,
        referenceNow
    );

    const updated = {
        ...subscription,
        ...calculateMockParticipantFields(
            subscription,
            participants,
            activeTerms,
            referenceNow
        )
    };

    subscriptionsStore[index] = updated;

    return {
        success: true,
        message: 'Participants invited successfully',
        data: {
            subscriptionId: updated._id,
            totalActivePrice: updated.totalActivePrice,
            acceptedParticipantsCount: updated.acceptedParticipantsCount,
            participants: structuredClone(updated.participants)
        }
    };
};

const removeMockParticipant = (id, identifier) => {
    const index = subscriptionsStore.findIndex(
        (subscription) => subscription._id === id
    );

    if (index === -1) {
        throw createMockError(
            404,
            'RESOURCE_NOT_FOUND',
            'Subscription not found'
        );
    }

    const subscription = subscriptionsStore[index];
    const normalizedIdentifier = identifier.trim().toLowerCase();

    const target = subscription.participants.find(
        (participant) =>
            participant.userId === normalizedIdentifier ||
            participant.email.toLowerCase() === normalizedIdentifier
    );

    if (!target) {
        throw createMockError(
            404,
            'RESOURCE_NOT_FOUND',
            'Participant not found'
        );
    }

    if (!subscription.isOwner && target.userId !== MOCK_CURRENT_USER_ID) {
        throw createMockError(
            403,
            'FORBIDDEN',
            'Participants can only remove themselves'
        );
    }

    if (target.isOwner) {
        throw createMockError(
            422,
            'OWNER_CANNOT_LEAVE',
            'The subscription owner cannot leave'
        );
    }

    const participants = subscription.participants.filter(
        (participant) => participant !== target
    );

    const referenceNow = new Date(MOCK_REFERENCE_DATE);
    const activeTerms = getActiveBillingTerms(
        subscription,
        referenceNow
    );

    const updated = {
        ...subscription,
        ...calculateMockParticipantFields(
            subscription,
            participants,
            activeTerms,
            referenceNow
        )
    };

    subscriptionsStore[index] = updated;

    return {
        success: true,
        data: structuredClone(updated)
    };
};

const respondToMockInvitation = (id, action) => {
    if (!['accept', 'decline'].includes(action)) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Invitation action must be accept or decline'
        );
    }

    const index = subscriptionsStore.findIndex(
        (subscription) => subscription._id === id
    );

    if (index === -1) {
        throw createMockError(
            404,
            'RESOURCE_NOT_FOUND',
            'Subscription not found'
        );
    }

    const subscription = subscriptionsStore[index];

    const participant = subscription.participants.find(
        (p) => p.userId === MOCK_CURRENT_USER_ID
    );

    if (!participant) {
        throw createMockError(
            403,
            'FORBIDDEN',
            'You are not invited to this subscription'
        );
    }

    if (participant.isOwner && action === 'decline') {
        throw createMockError(
            422,
            'OWNER_CANNOT_LEAVE',
            'The subscription owner cannot leave'
        );
    }

    if (participant.invitationStatus !== 'Pending') {
        throw createMockError(
            400,
            'BUSINESS_RULE_VIOLATION',
            'Invitation is not pending'
        );
    }

    if (action === 'decline') {
        const response = removeMockParticipant(
            id,
            MOCK_CURRENT_USER_ID
        );

        return {
            ...response,
            message: 'Invitation declined successfully'
        };
    }

    const participants = subscription.participants.map(
        (p) =>
            p.userId === MOCK_CURRENT_USER_ID
                ? { ...p, invitationStatus: 'Accepted' }
                : p
    );

    const referenceNow = new Date(MOCK_REFERENCE_DATE);
    const activeTerms = getActiveBillingTerms(
        subscription,
        referenceNow
    );

    const updated = {
        ...subscription,
        ...calculateMockParticipantFields(
            subscription,
            participants,
            activeTerms,
            referenceNow
        )
    };

    subscriptionsStore[index] = updated;

    return {
        success: true,
        data: structuredClone(updated)
    };
};

const updateMockPaymentStatus = (id, paymentStatus) => {
    if (!['Paid', 'Unpaid'].includes(paymentStatus)) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Payment status must be Paid or Unpaid'
        );
    }

    const index = subscriptionsStore.findIndex(
        (subscription) => subscription._id === id
    );

    if (index === -1) {
        throw createMockError(
            404,
            'RESOURCE_NOT_FOUND',
            'Subscription not found'
        );
    }

    const subscription = subscriptionsStore[index];

    const participant = subscription.participants.find(
        (p) =>
            p.userId === MOCK_CURRENT_USER_ID &&
            p.invitationStatus === 'Accepted'
    );

    if (!participant) {
        throw createMockError(
            403,
            'FORBIDDEN',
            'Only accepted participants can update payment status'
        );
    }

    const updatedParticipant = {
        ...participant,
        paymentStatus,
        paidAt: paymentStatus === 'Paid'
            ? new Date().toISOString()
            : null
    };

    const participants = subscription.participants.map(
        (p) =>
            p.userId === MOCK_CURRENT_USER_ID
                ? updatedParticipant
                : p
    );

    subscriptionsStore[index] = {
        ...subscription,
        participants
    };

    return {
        success: true,
        data: {
            subscriptionId: id,
            participant: {
                userId: updatedParticipant.userId,
                email: updatedParticipant.email,
                paymentStatus: updatedParticipant.paymentStatus,
                paidAt: updatedParticipant.paidAt
            }
        }
    };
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

            let subscriptions = structuredClone(subscriptionsStore).filter(
                (subscription) =>
                    subscription.ownerUserId === MOCK_CURRENT_USER_ID ||
                    subscription.participants.some(
                        (participant) =>
                            participant.userId === MOCK_CURRENT_USER_ID &&
                            participant.invitationStatus === 'Accepted'
                    )
            );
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
            const hasAccess =
                found.ownerUserId === MOCK_CURRENT_USER_ID ||
                found.participants.some(
                    (participant) =>
                        participant.userId === MOCK_CURRENT_USER_ID
                );

            if (!hasAccess) {
                throw createMockError(
                    403,
                    'FORBIDDEN',
                    'You do not have access to this subscription'
                );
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
        if (url === '/auth/login') {
            await delay();

            const user = mockUserResponse.data.user;

            if (
                payload?.email?.trim().toLowerCase() !== user.email ||
                payload?.password !== 'Password123!'
            ) {
                throw createMockError(
                    401,
                    'INVALID_CREDENTIALS',
                    'Invalid email or password'
                );
            }

            return {
                success: true,
                data: {
                    token: 'mock-development-token',
                    user: structuredClone(user)
                }
            };
        }
        await delay();

        const participantsMatch = url.match(
            /^\/subscriptions\/([^/]+)\/participants$/
        );

        if (participantsMatch) {
            return addMockParticipants(
                participantsMatch[1],
                payload?.emails
            );
        }

        if (url === '/subscriptions') {
            const created = buildMockSubscriptionRecord(payload || {}, null);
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
            const updated = buildMockSubscriptionRecord(payload || {}, subscriptionsStore[idx]);
            subscriptionsStore[idx] = updated;
            return {
                success: true,
                data: structuredClone(updated)
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Mock PUT endpoint not found');
    },

    async patch(url, payload) {
        await delay();

        const invitationMatch = url.match(
            /^\/subscriptions\/([^/]+)\/participants\/invitation$/
        );

        if (invitationMatch) {
            return respondToMockInvitation(
                invitationMatch[1],
                payload?.action
            );
        }

        const paymentMatch = url.match(
            /^\/subscriptions\/([^/]+)\/participants\/payment$/
        );

        if (paymentMatch) {
            return updateMockPaymentStatus(
                paymentMatch[1],
                payload?.paymentStatus
            );
        }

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

        const participantMatch = url.match(
            /^\/subscriptions\/([^/]+)\/participants\/([^/]+)$/
        );

        if (participantMatch) {
            return removeMockParticipant(
                participantMatch[1],
                decodeURIComponent(participantMatch[2])
            );
        }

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