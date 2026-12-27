import {
    DEFAULT_AVATAR_ID,
    isValidAvatarId,
} from '../constants/avatar-ids.constants.js';
import {
    mockUserResponse,
    mockAuthResponse,
    MOCK_REFERENCE_DATE,
    MOCK_EXCHANGE_RATE,
    MOCK_CURRENT_USER_ID,
    MOCK_NOTIFICATION_TESTER_ID,
    MOCK_NOTIFICATION_TESTER_EMAIL,
    MOCK_NOTIFICATION_TESTER_PASSWORD,
    mockSubscriptionDetails,
    mockPendingSubscription,
    mockNotificationTesterUser,
    mockNotificationTesterSubscriptionDetails,
    mockNotificationTesterPendingSubscription,
    toSubscriptionListItem,
    computeMockSubscriptionsSummary,
    mockProductsResponse,
    mockNotificationTesterProducts,
    mockNotificationsResponse,
    mockNotificationTesterNotifications,
} from './mockData.js';
import { TOKEN_STORAGE_KEY } from '../constants/auth.constants.js';
import {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE_BYTES,
    ALLOWED_DOCUMENT_MIME_TYPES,
    ALLOWED_IMAGE_MIME_TYPES,
} from '../constants/product.constants.js';
import { calculateWarrantyEndDateFromDuration } from '../utils/products.utils.js';
import { countUnreadNotifications } from '../utils/notifications.utils.js';

const clone = (value) => JSON.parse(JSON.stringify(value));


const MS_PER_DAY = 24 * 60 * 60 * 1000;

function createApiError(status, code, message, details = []) {
    return {
        success: false,
        status,
        error: {
            code,
            message,
            details,
        },
    };
}

function withMockAvatar(user) {
    return {
        ...user,
        avatarId: isValidAvatarId(user.avatarId)
            ? user.avatarId
            : DEFAULT_AVATAR_ID,
    };
}

function getEffectiveMockUser() {
    try {
        const raw = localStorage.getItem('watchdog_mock_user');
        if (raw) {
            const parsed = JSON.parse(raw);
            const baseUser = parsed.email === MOCK_NOTIFICATION_TESTER_EMAIL
                ? mockNotificationTesterUser
                : mockUserResponse.data.user;
            return withMockAvatar({ ...clone(baseUser), ...parsed });
        }
    } catch {
        // ignore storage errors
    }
    return withMockAvatar(clone(mockUserResponse.data.user));
}

const isNotificationTesterSession = () =>
    getEffectiveMockUser().email === MOCK_NOTIFICATION_TESTER_EMAIL;

const getCurrentMockUserId = () =>
    isNotificationTesterSession()
        ? MOCK_NOTIFICATION_TESTER_ID
        : MOCK_CURRENT_USER_ID;

function saveMockUser(user) {
    try {
        localStorage.setItem('watchdog_mock_user', JSON.stringify(withMockAvatar(user)));
    } catch {
        // ignore storage errors
    }
}


let inMemoryProdStateOverride = null;

let mockProductsStore = null;
const mockBlobStore = new Map();
const NOTIFICATIONS_STORAGE_PREFIX = 'watchdog_mock_notifications:';

function buildDefaultProductsStore() {
    if (isNotificationTesterSession()) {
        return clone(mockNotificationTesterProducts);
    }
    return clone(mockProductsResponse.data.products);
}

function buildDefaultNotificationsStore() {
    let notifications;
    if (isNotificationTesterSession()) {
        notifications = mockNotificationTesterNotifications;
    } else {
        notifications = mockNotificationsResponse.data.notifications;
    }

    return clone(notifications).map((notification) => ({
        ...notification,
        isRead: notification.isRead === true,
    }));
}

function getProductsStore() {
    if (!mockProductsStore) {
        mockProductsStore = buildDefaultProductsStore();
    }
    return mockProductsStore;
}

function getNotificationsStorageKey() {
    return `${NOTIFICATIONS_STORAGE_PREFIX}${getCurrentMockUserId()}`;
}

function getNotificationsStore() {
    try {
        const stored = JSON.parse(localStorage.getItem(getNotificationsStorageKey()));
        if (Array.isArray(stored)) {
            // Copies saved before canNavigate was added to the fixtures get it from there.
            const canNavigateById = new Map(buildDefaultNotificationsStore()
                .map(({ _id, canNavigate }) => [_id, canNavigate]));
            return stored.map((notification) => ({
                ...notification,
                canNavigate: notification.canNavigate ?? canNavigateById.get(notification._id),
                isRead: notification.isRead === true,
            }));
        }
    } catch {
        // Fall back to the fixtures if storage is unavailable or invalid.
    }
    return buildDefaultNotificationsStore();
}

function saveNotificationsStore(notifications) {
    try {
        localStorage.setItem(getNotificationsStorageKey(), JSON.stringify(notifications));
    } catch {
        throw createApiError(500, 'INTERNAL_SERVER_ERROR', 'Could not save notification changes');
    }
}

function resetMockSessionStores() {
    resetSubscriptionStore();
    mockProductsStore = buildDefaultProductsStore();
    mockBlobStore.clear();

    inMemoryProdStateOverride = null;
    try {
        localStorage.removeItem('watchdog_mock_sub_state');
        localStorage.removeItem('watchdog_mock_prod_state');
    } catch {
        // ignore storage errors
    }
}

export function resetMockStore() {
    resetMockSessionStores();
    try {
        localStorage.removeItem(getNotificationsStorageKey());
    } catch {
        // Ignore storage errors when resetting test fixtures.
    }
}

export function setMockProductState(state) {
    inMemoryProdStateOverride = state ?? null;
    try {
        if (!state) {
            localStorage.removeItem('watchdog_mock_prod_state');
        } else {
            localStorage.setItem('watchdog_mock_prod_state', state);
        }
    } catch {
        // ignore storage errors
    }
}

function getSimulatedProdState() {
    if (inMemoryProdStateOverride) {
        return inMemoryProdStateOverride;
    }
    try {
        return localStorage.getItem('watchdog_mock_prod_state');
    } catch {
        return null;
    }
}

function getUtcDayStart(value) {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    d.setUTCHours(0, 0, 0, 0);
    return d;
}

// --- Products Mock Helpers ---

function recalculateProductWarrantyFields(product) {
    const endDay = getUtcDayStart(product.warrantyEndDate);
    const refDay = getUtcDayStart(
        isNotificationTesterSession()
            ? new Date()
            : MOCK_REFERENCE_DATE
    );
    const days = endDay ? Math.round((endDay.getTime() - refDay.getTime()) / MS_PER_DAY) : 0;
    product.daysUntilExpiration = days;
    product.isWarrantyExpired = days < 0;
    return product;
}

function formatProductSummary(product) {
    recalculateProductWarrantyFields(product);
    const docs = product.documents || [];
    const productImage = docs.find((doc) => doc.type === 'ProductImage');
    const copy = clone(product);
    delete copy.documents;
    delete copy.updatedAt;
    return {
        ...copy,
        documentsCount: docs.length,
        thumbnailUrl: productImage ? productImage.filePath : null,
    };
}

function createSamplePreviewSvg(title, subtitle) {
    const safeTitle = String(title || 'WatchDog').replace(/[<>&"]/g, '');
    const safeSub = String(subtitle || '').replace(/[<>&"]/g, '');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
        <defs>
            <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#0f172a"/>
                <stop offset="100%" stop-color="#1e3a8a"/>
            </linearGradient>
        </defs>
        <rect width="800" height="520" rx="24" fill="url(#bg)"/>
        <rect x="44" y="44" width="712" height="432" rx="18" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.18)"/>
        <text x="400" y="235" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="34" font-weight="bold">${safeTitle}</text>
        <text x="400" y="285" text-anchor="middle" fill="#93c5fd" font-family="Arial, sans-serif" font-size="20">${safeSub}</text>
        <text x="400" y="340" text-anchor="middle" fill="#cbd5e1" font-family="Arial, sans-serif" font-size="15">WatchDog Document Preview (Mock Mode)</text>
    </svg>`;
}

function createMinimalValidPdfBytes(title) {
    const clean = String(title || 'WatchDog Document').replace(/[^\x20-\x7E]/g, '_');
    const stream = `BT /F1 18 Tf 50 720 Td (${clean}) Tj 0 -30 Td (WatchDog Digital Receipt & Warranty Vault) Tj ET`;
    const pdf = `%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj
3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj
4 0 obj << /Length ${stream.length} >> stream
${stream}
endstream endobj
5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj
xref
0 6
0000000000 65535 f${' '}
0000000009 00000 n${' '}
0000000058 00000 n${' '}
0000000115 00000 n${' '}
0000000241 00000 n${' '}
0000000340 00000 n${' '}
trailer << /Size 6 /Root 1 0 R >>
startxref
408
%%EOF`;
    return new TextEncoder().encode(pdf);
}

async function parseMockProductMultipart(formData) {
    const body = {};
    const files = [];

    for (const [key, value] of formData.entries()) {
        if (key === 'files' && value && typeof value === 'object' && 'size' in value) {
            files.push(value);
        } else {
            body[key] = value;
        }
    }

    return { body, files };
}

async function validateAndStoreMockDocuments(productId, files = [], rawDocumentTypes) {
    if (files.length > MAX_PRODUCT_DOCUMENTS) {
        return {
            error: createApiError(
                400,
                'MAX_FILES_EXCEEDED',
                `A product can contain up to ${MAX_PRODUCT_DOCUMENTS} documents`
            ),
        };
    }

    let types = rawDocumentTypes;
    if (typeof types === 'string') {
        try {
            types = JSON.parse(types);
        } catch {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'Document types must be a valid JSON array'),
            };
        }
    }

    if (types === undefined) {
        types = files.map(() => 'Receipt');
    }

    if (!Array.isArray(types) || types.length !== files.length) {
        return {
            error: createApiError(400, 'VALIDATION_ERROR', 'Each file must have a valid document type'),
        };
    }

    const storedDocs = [];

    for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        const type = types[i];

        if (!['Receipt', 'WarrantyCertificate', 'ProductImage'].includes(type)) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'Each file must have a valid document type'),
            };
        }

        if (!file || file.size === 0) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'Invalid file content'),
            };
        }

        if (file.size > MAX_FILE_SIZE_BYTES) {
            return {
                error: createApiError(400, 'FILE_TOO_LARGE', 'File size exceeds the allowed limit'),
            };
        }

        if (!ALLOWED_DOCUMENT_MIME_TYPES.includes(file.type)) {
            return {
                error: createApiError(400, 'INVALID_FILE_TYPE', 'Unsupported or invalid file type'),
            };
        }

        if (type === 'ProductImage' && !ALLOWED_IMAGE_MIME_TYPES.includes(file.type)) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'Product image must be an image file'),
            };
        }

        const docId = `674f4${Date.now().toString(16)}${i}`;
        const fileName = file.name || `document-${i + 1}`;
        const filePath = `/api/v1/products/${productId}/documents/${docId}/file`;

        if (typeof file.arrayBuffer === 'function') {
            const buffer = await file.arrayBuffer();
            mockBlobStore.set(`${productId}:${docId}`, new Blob([buffer], { type: file.type }));
        }

        storedDocs.push({
            _id: docId,
            fileName,
            filePath,
            mimeType: file.type,
            type,
            uploadedAt: new Date().toISOString(),
        });
    }

    return { error: null, documents: storedDocs };
}

function resolveMockWarrantyEndDate(body, purchaseDateIso) {
    const hasEndDate = body.warrantyEndDate !== undefined && body.warrantyEndDate !== null && body.warrantyEndDate !== '';
    const hasDurationValue =
        body.warrantyDurationValue !== undefined &&
        body.warrantyDurationValue !== null &&
        body.warrantyDurationValue !== '';
    const hasDurationUnit =
        body.warrantyDurationUnit !== undefined &&
        body.warrantyDurationUnit !== null &&
        body.warrantyDurationUnit !== '';

    if (hasEndDate && (hasDurationValue || hasDurationUnit)) {
        return {
            error: createApiError(
                400,
                'VALIDATION_ERROR',
                'Provide either a warranty end date or a warranty duration'
            ),
        };
    }

    if (hasEndDate) {
        const parsedEnd = getUtcDayStart(body.warrantyEndDate);
        if (!parsedEnd) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'warrantyEndDate must be a valid ISO date'),
            };
        }
        if (parsedEnd.getTime() < new Date(purchaseDateIso).getTime()) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'Warranty end date cannot precede purchase date'),
            };
        }
        return { error: null, warrantyEndDate: parsedEnd.toISOString() };
    }

    if (hasDurationValue || hasDurationUnit) {
        const val = Number(body.warrantyDurationValue);
        if (!Number.isSafeInteger(val) || val <= 0) {
            return {
                error: createApiError(
                    400,
                    'VALIDATION_ERROR',
                    'Warranty duration must be a positive integer'
                ),
            };
        }
        if (!['months', 'years'].includes(body.warrantyDurationUnit)) {
            return {
                error: createApiError(
                    400,
                    'VALIDATION_ERROR',
                    'Warranty duration unit must be months or years'
                ),
            };
        }

        const calculated = calculateWarrantyEndDateFromDuration(
            purchaseDateIso,
            val,
            body.warrantyDurationUnit
        );

        if (!calculated) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'Warranty duration is out of range'),
            };
        }

        return { error: null, warrantyEndDate: calculated.toISOString() };
    }

    return {
        error: createApiError(422, 'WARRANTY_REQUIRED', 'Warranty information is required'),
    };
}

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

const buildDefaultSubscriptionsStore = () => structuredClone(
    isNotificationTesterSession()
        ? [
            ...mockNotificationTesterSubscriptionDetails,
            mockNotificationTesterPendingSubscription,
        ]
        : [...mockSubscriptionDetails, mockPendingSubscription]
);

let subscriptionsStore = buildDefaultSubscriptionsStore();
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
        throw createMockError(400, 'VALIDATION_ERROR', `Invalid date for ${fieldName}`);
    }
    const parsed = value instanceof Date ? new Date(value.getTime()) : new Date(value);
    if (Number.isNaN(parsed.getTime())) {
        throw createMockError(400, 'VALIDATION_ERROR', `Invalid date for ${fieldName}`);
    }
    return parsed;
};

const getSubscriptionUtcDayStart = (date) =>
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
    const anchorDayStart = getSubscriptionUtcDayStart(
        toValidDate(originalBillingDate, 'originalBillingDate')
    );
    const todayDayStart = getSubscriptionUtcDayStart(toValidDate(referenceDate, 'referenceDate'));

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
        const start = getSubscriptionUtcDayStart(
            new Date(
                Math.max(
                    monthStart.getTime(),
                    getSubscriptionUtcDayStart(new Date(subscription.originalBillingDate)).getTime()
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
        let cursor = getSubscriptionUtcDayStart(new Date(subscription.nextBillingDate));
        const originalStart = getSubscriptionUtcDayStart(new Date(subscription.originalBillingDate));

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
        throw createMockError(400, 'VALIDATION_ERROR', 'offer must be an object or null');
    }

    const { type } = offer;
    if (!['freeTrial', 'introductoryPrice'].includes(type)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Offer type must be freeTrial or introductoryPrice');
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
                'offer.durationDays must be a positive integer'
            );
        }
        endDateObj = new Date(startDateObj.getTime() + durationDays * MS_PER_DAY);
    } else {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Provide either offer.endDate or offer.durationDays'
        );
    }

    if (endDateObj.getTime() < startDateObj.getTime()) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'offer.endDate must be on or after offer.startDate'
        );
    }

    const offerCurrency = offer.currency || currency;
    if (!VALID_CURRENCIES.includes(offerCurrency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'offer.currency must be ILS or USD');
    }

    const offerFrequency = offer.frequency || frequency;
    if (!VALID_FREQUENCIES.includes(offerFrequency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid offer.frequency');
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
            'offer.price must be greater than or equal to 0'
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
    [
        ...mockSubscriptionDetails,
        ...mockNotificationTesterSubscriptionDetails,
        mockNotificationTesterPendingSubscription,
    ]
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
        (p) => p.userId != null && p.userId === getCurrentMockUserId()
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
        throw createMockError(400, 'VALIDATION_ERROR', 'Price must be greater than or equal to 0');
    }

    const currency = payload.currency ?? existing?.currency ?? 'ILS';
    if (!VALID_CURRENCIES.includes(currency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Currency must be ILS or USD');
    }

    const frequency = payload.frequency ?? existing?.frequency ?? 'monthly';
    if (!VALID_FREQUENCIES.includes(frequency)) {
        throw createMockError(400, 'VALIDATION_ERROR', 'Invalid billing frequency');
    }

    const installmentsCount = Number(
        payload.installmentsCount ?? existing?.installmentsCount ?? 1
    );
    if (!Number.isInteger(installmentsCount) || installmentsCount < 1) {
        throw createMockError(400, 'VALIDATION_ERROR', 'installmentsCount must be an integer greater than or equal to 1');
    }
    if (installmentsCount > 1 && frequency !== 'yearly') {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            'Monthly installments are only supported for yearly subscriptions'
        );
    }
    if (frequency === 'yearly' && installmentsCount > MAX_YEARLY_INSTALLMENTS) {
        throw createMockError(
            400,
            'VALIDATION_ERROR',
            `Yearly subscriptions can have up to ${MAX_YEARLY_INSTALLMENTS} monthly installments`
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
            const trialEndDay = getSubscriptionUtcDayStart(new Date(normalizedOffer.endDate));
            const todayDay = getSubscriptionUtcDayStart(referenceNow);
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
        const currentUser = getEffectiveMockUser();
        const ownerEmail = currentUser.email;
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
                    userId: getCurrentMockUserId(),
                    name: currentUser.name,
                    email: ownerEmail,
                    isOwner: true,
                    invitationStatus: 'Accepted',
                    paymentStatus: 'Unpaid',
                    paidAt: null,
                    shareAmount: totalActivePrice
                },
                ...uniqueOtherEmails.map(createMockPendingParticipant)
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
        ownerUserId: existing?.ownerUserId || getCurrentMockUserId(),
        name: trimmedName,
        category,
        icon: payload.icon !== undefined
        ? payload.icon: existing?.icon ?? null,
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

const resetSubscriptionStore = () => {
    subscriptionsStore = buildDefaultSubscriptionsStore();
    mockSubscriptionState = 'populated';
    if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(MOCK_SUB_STATE_KEY);
    }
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
            'Provide at least one valid email address'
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
            'Only the subscription owner can invite participants'
        );
    }

    if (subscription.status === 'Canceled') {
        throw createMockError(
            400,
            'BUSINESS_RULE_VIOLATION',
            'Cannot add participants to a canceled subscription'
        );
    }

    const ownerEmail = getEffectiveMockUser().email;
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
            'One of the participants is already in the subscription'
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
        message: 'Invitations sent successfully',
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
            'Participant not found in this subscription'
        );
    }

    if (!subscription.isOwner && target.userId !== getCurrentMockUserId()) {
        throw createMockError(
            403,
            'FORBIDDEN',
            'You do not have permission to remove this participant'
        );
    }

    if (target.isOwner) {
        throw createMockError(
            422,
            'OWNER_CANNOT_LEAVE',
            'The subscription owner cannot leave; cancel or delete the subscription instead'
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
            'Action must be accept or decline'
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
        (p) => p.userId === getCurrentMockUserId()
    );

    if (!participant) {
        throw createMockError(
            403,
            'FORBIDDEN',
            'You are not an invited participant in this subscription'
        );
    }

    if (participant.isOwner && action === 'decline') {
        throw createMockError(
            422,
            'OWNER_CANNOT_LEAVE',
            'The subscription owner cannot decline or leave their own subscription'
        );
    }

    if (participant.invitationStatus !== 'Pending') {
        throw createMockError(
            400,
            'BUSINESS_RULE_VIOLATION',
            'This invitation has already been accepted'
        );
    }

    if (action === 'decline') {
        const response = removeMockParticipant(
            id,
            getCurrentMockUserId()
        );

        return {
            ...response,
            message: 'Invitation declined. You have been removed from the subscription.'
        };
    }

    const participants = subscription.participants.map(
        (p) =>
            p.userId === getCurrentMockUserId()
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
            p.userId === getCurrentMockUserId() &&
            p.invitationStatus === 'Accepted'
    );

    if (!participant) {
        throw createMockError(
            403,
            'FORBIDDEN',
            'Only participants who have accepted the invitation can update their payment status'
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
            p.userId === getCurrentMockUserId()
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

const subscriptionHandlers = {
    async get(url, config = {}) {
        await delay();

        if (url === '/subscriptions') {
            const state = getEffectiveMockState();
            if (state === 'error') {
                throw createMockError(
                    500,
                    'INTERNAL_SERVER_ERROR',
                    'An unexpected server error occurred'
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
                    subscription.ownerUserId === getCurrentMockUserId() ||
                    subscription.participants.some(
                        (participant) =>
                            participant.userId === getCurrentMockUserId() &&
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
                found.ownerUserId === getCurrentMockUserId() ||
                found.participants.some(
                    (participant) =>
                        participant.userId === getCurrentMockUserId()
                );

            if (!hasAccess) {
                throw createMockError(
                    403,
                    'FORBIDDEN',
                    'You do not have permission to view this subscription'
                );
            }

            return {
                success: true,
                data: structuredClone(found)
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Route not found');
    },

    async post(url, payload) {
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

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Route not found');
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
                    'Only the subscription owner can update this subscription'
                );
            }
            if (subscriptionsStore[idx].status === 'Canceled') {
                throw createMockError(
                    400,
                    'BUSINESS_RULE_VIOLATION',
                    'Cannot update a canceled subscription'
                );
            }
            const updated = buildMockSubscriptionRecord(payload || {}, subscriptionsStore[idx]);
            subscriptionsStore[idx] = updated;
            return {
                success: true,
                data: structuredClone(updated)
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Route not found');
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

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Route not found');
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
                message: 'Subscription deleted successfully'
            };
        }

        throw createMockError(404, 'RESOURCE_NOT_FOUND', 'Route not found');
    }
};

const mockClient = {
    async request(config = {}) {
        const method = (config.method || 'GET').toUpperCase();
        const url = config.url || '';
        const body = config.data || {};
        const params = config.params || {};

        const markOneRead = method === 'PATCH' && /^\/notifications\/[^/]+\/read$/.test(url);
        const markAllRead = method === 'PATCH' && url === '/notifications/read-all';
        // Commit local read changes before yielding, so a reload cannot interrupt the mock write.
        if (!markOneRead && !markAllRead) {
            await new Promise((resolve) => setTimeout(resolve, 120));
        }

        const requireAuth = () => {
            const token = localStorage.getItem(TOKEN_STORAGE_KEY);
            if (!token) {
                throw createApiError(401, 'UNAUTHORIZED', 'Authentication token is required');
            }
        };

        // --- Auth routes ---
        if (method === 'POST' && url === '/auth/login') {
            if (!body.email || !body.password) {
                throw createApiError(400, 'VALIDATION_ERROR', 'Invalid input data', [
                    { field: 'email', message: 'Email and password are required' },
                ]);
            }
            const normalizedEmail = String(body.email).trim().toLowerCase();
            const isNotificationTester =
                normalizedEmail === MOCK_NOTIFICATION_TESTER_EMAIL;

            if (
                body.password === 'wrongpassword' ||
                (isNotificationTester &&
                    body.password !== MOCK_NOTIFICATION_TESTER_PASSWORD)
            ) {
                throw createApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
            }

            const user = isNotificationTester
                ? clone(mockNotificationTesterUser)
                : {
                    ...clone(mockUserResponse.data.user),
                    email: normalizedEmail,
                };
            saveMockUser(user);
            resetMockSessionStores();
            return {
                success: true,
                data: { token: mockAuthResponse.data.token, user: withMockAvatar(user) },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/auth/register') {
            if (body.preferredLanguage !== undefined && !['en', 'he'].includes(body.preferredLanguage)) {
                throw createApiError(400, 'VALIDATION_ERROR', 'Preferred language must be en or he');
            }
            if (body.email === 'taken@example.com') {
                throw createApiError(409, 'EMAIL_ALREADY_EXISTS', 'This email address is already registered', [
                    { field: 'email', message: 'This email address is already registered' },
                ]);
            }
            const user = {
                ...clone(mockUserResponse.data.user),
                name: body.name || 'New user',
                email: body.email || 'user@example.com',
                preferredLanguage: body.preferredLanguage ?? 'en',
                pendingEmail: null,
            };
            saveMockUser(user);
            return {
                success: true,
                data: { token: mockAuthResponse.data.token, user: withMockAvatar(user) },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/auth/forgot-password') {
            return {
                success: true,
                data: {
                    message: 'If the email exists, a password reset link has been sent',
                },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/auth/reset-password') {
            if (!body.token || body.token === 'invalid-token') {
                throw createApiError(400, 'INVALID_OR_EXPIRED_TOKEN', 'The password reset link is invalid or has expired');
            }
            return {
                success: true,
                data: { message: 'Password reset successfully' },
                meta: {},
            };
        }

        // --- User & Profile routes ---
        if (method === 'GET' && url === '/users/me') {
            requireAuth();
            return {
                success: true,
                data: { user: getEffectiveMockUser() },
                meta: {},
            };
        }

        if (method === 'PATCH' && url === '/users/me') {
            requireAuth();
            if (body.preferredLanguage !== undefined && !['en', 'he'].includes(body.preferredLanguage)) {
                throw createApiError(400, 'VALIDATION_ERROR', 'Preferred language must be en or he');
            }
            if (
                body.avatarId !== undefined &&
                !isValidAvatarId(body.avatarId)
            ) {
                throw createApiError(
                    400,
                    'VALIDATION_ERROR',
                    'Invalid avatar selection',
                    [{
                        field: 'avatarId',
                        message: 'Please select a valid avatar',
                    }]
                );
            }

            const current = getEffectiveMockUser();
            const updated = {
                ...current,
                avatarId: body.avatarId ?? current.avatarId,
                ...(body.name !== undefined ? { name: body.name.trim() } : {}),
                ...(body.preferredLanguage !== undefined
                    ? { preferredLanguage: body.preferredLanguage }
                    : {}),
                ...(body.emailNotificationsEnabled !== undefined
                    ? { emailNotificationsEnabled: Boolean(body.emailNotificationsEnabled) }
                    : {}),
                updatedAt: new Date().toISOString(),
            };
            saveMockUser(updated);
            return {
                success: true,
                data: { user: updated },
                meta: {},
            };
        }

        if (method === 'PATCH' && url === '/users/me/password') {
            requireAuth();
            if (body.currentPassword === 'wrongpassword') {
                throw createApiError(401, 'INVALID_CREDENTIALS', 'The current password is incorrect');
            }
            return {
                success: true,
                data: { message: 'Password updated successfully' },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/users/me/email-change') {
            requireAuth();
            if (body.currentPassword === 'wrongpassword') {
                throw createApiError(401, 'INVALID_CREDENTIALS', 'The current password is incorrect');
            }
            if (body.newEmail === 'taken@example.com') {
                throw createApiError(409, 'EMAIL_ALREADY_EXISTS', 'This email address is already registered');
            }
            const current = getEffectiveMockUser();
            const updated = { ...current, pendingEmail: body.newEmail };
            saveMockUser(updated);
            return {
                success: true,
                data: { pendingEmail: body.newEmail },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/users/verify-email-change') {
            if (!body.token || body.token === 'invalid-token') {
                throw createApiError(400, 'INVALID_OR_EXPIRED_TOKEN', 'The email verification link is invalid or has expired');
            }
            const current = getEffectiveMockUser();
            const nextEmail = current.pendingEmail || 'verified@example.com';
            const updated = { ...current, email: nextEmail, pendingEmail: null };
            saveMockUser(updated);
            return {
                success: true,
                data: { email: nextEmail },
                meta: {},
            };
        }

        // --- Subscriptions routes ---
        if (url === '/subscriptions' || url.startsWith('/subscriptions/')) {
            switch (method) {
                case 'GET':
                    return subscriptionHandlers.get(url, config);
                case 'POST':
                    return subscriptionHandlers.post(url, body);
                case 'PUT':
                    return subscriptionHandlers.put(url, body);
                case 'PATCH':
                    return subscriptionHandlers.patch(url, body);
                case 'DELETE':
                    return subscriptionHandlers.delete(url);
                default:
                    throw createApiError(405, 'METHOD_NOT_ALLOWED', 'Method not allowed');
            }
        }

        // --- Products routes ---
        if (method === 'GET' && url === '/products') {
            const simState = getSimulatedProdState();
            if (simState === 'error') {
                throw createApiError(500, 'INTERNAL_SERVER_ERROR', 'An unexpected server error occurred');
            }
            if (simState === 'empty') {
                return {
                    success: true,
                    data: { products: [] },
                };
            }

            const store = getProductsStore();
            return {
                success: true,
                data: {
                    products: store.map(formatProductSummary),
                },
            };
        }

        if (method === 'GET' && /^\/products\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getProductsStore();
            const product = store.find((item) => item._id === id);
            if (!product) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }
            recalculateProductWarrantyFields(product);
            return {
                success: true,
                data: { product: clone(product) },
            };
        }

        if (method === 'POST' && url === '/products') {
            const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
            const parsed = isFormData
                ? await parseMockProductMultipart(body)
                : { body, files: [] };

            const payload = parsed.body || {};
            const name = payload.name ? String(payload.name).trim() : '';
            if (!name) {
                throw createApiError(400, 'VALIDATION_ERROR', 'name is required', [
                    { field: 'name', message: 'name is required' },
                ]);
            }

            const parsedPurchaseDate = getUtcDayStart(payload.purchaseDate);
            if (!parsedPurchaseDate) {
                throw createApiError(400, 'VALIDATION_ERROR', 'purchaseDate must be a valid ISO date', [
                    { field: 'purchaseDate', message: 'purchaseDate must be a valid ISO date' },
                ]);
            }

            const purchaseDateIso = parsedPurchaseDate.toISOString();
            const warrantyResult = resolveMockWarrantyEndDate(payload, purchaseDateIso);
            if (warrantyResult.error) {
                throw warrantyResult.error;
            }

            const productId = `674f3${Date.now().toString(16)}`;
            const docResult = await validateAndStoreMockDocuments(
                productId,
                parsed.files,
                payload.documentTypes
            );
            if (docResult.error) {
                throw docResult.error;
            }

            const nowIso = new Date().toISOString();
            const newProduct = recalculateProductWarrantyFields({
                _id: productId,
                userId: '674f1a2b3c4d5e6f7a8b9c01',
                name,
                purchaseDate: purchaseDateIso,
                warrantyEndDate: warrantyResult.warrantyEndDate,
                storeName: payload.storeName ? String(payload.storeName).trim() : null,
                notes: payload.notes ? String(payload.notes).trim() : null,
                documents: docResult.documents,
                createdAt: nowIso,
                updatedAt: nowIso,
            });

            const store = getProductsStore();
            store.unshift(newProduct);

            return {
                success: true,
                data: { product: clone(newProduct) },
            };
        }

        if (method === 'PUT' && /^\/products\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getProductsStore();
            const product = store.find((item) => item._id === id);
            if (!product) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }

            const updates = {};

            if (Object.hasOwn(body, 'name')) {
                const name = body.name ? String(body.name).trim() : '';
                if (!name) {
                    throw createApiError(400, 'VALIDATION_ERROR', 'name is required', [
                        { field: 'name', message: 'name is required' },
                    ]);
                }
                updates.name = name;
            }

            if (Object.hasOwn(body, 'purchaseDate')) {
                const parsedPurchase = getUtcDayStart(body.purchaseDate);
                if (!parsedPurchase) {
                    throw createApiError(400, 'VALIDATION_ERROR', 'purchaseDate must be a valid ISO date');
                }
                updates.purchaseDate = parsedPurchase.toISOString();
            }

            if (Object.hasOwn(body, 'storeName')) {
                updates.storeName = body.storeName ? String(body.storeName).trim() : null;
            }

            if (Object.hasOwn(body, 'notes')) {
                updates.notes = body.notes ? String(body.notes).trim() : null;
            }

            const effectivePurchaseDate = updates.purchaseDate ?? product.purchaseDate;
            const hasWarrantyField =
                Object.hasOwn(body, 'warrantyEndDate') ||
                Object.hasOwn(body, 'warrantyDurationValue') ||
                Object.hasOwn(body, 'warrantyDurationUnit');

            if (hasWarrantyField) {
                const warrantyResult = resolveMockWarrantyEndDate(body, effectivePurchaseDate);
                if (warrantyResult.error) {
                    throw warrantyResult.error;
                }
                updates.warrantyEndDate = warrantyResult.warrantyEndDate;
            } else if (
                new Date(product.warrantyEndDate).getTime() < new Date(effectivePurchaseDate).getTime()
            ) {
                throw createApiError(
                    400,
                    'VALIDATION_ERROR',
                    'Warranty end date cannot precede purchase date'
                );
            }

            if (Object.keys(updates).length === 0) {
                throw createApiError(400, 'VALIDATION_ERROR', 'No valid fields to update');
            }

            Object.assign(product, updates, { updatedAt: new Date().toISOString() });
            recalculateProductWarrantyFields(product);

            return {
                success: true,
                data: { product: clone(product) },
            };
        }

        if (method === 'POST' && /^\/products\/[^/]+\/documents$/.test(url)) {
            const id = url.split('/')[2];
            const store = getProductsStore();
            const product = store.find((item) => item._id === id);
            if (!product) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }

            const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
            const parsed = isFormData
                ? await parseMockProductMultipart(body)
                : { body, files: [] };

            if (parsed.files.length === 0) {
                throw createApiError(400, 'VALIDATION_ERROR', 'At least one file is required');
            }

            if ((product.documents?.length || 0) + parsed.files.length > MAX_PRODUCT_DOCUMENTS) {
                throw createApiError(
                    400,
                    'MAX_FILES_EXCEEDED',
                    `A product can contain up to ${MAX_PRODUCT_DOCUMENTS} documents`
                );
            }

            const docResult = await validateAndStoreMockDocuments(
                id,
                parsed.files,
                parsed.body?.documentTypes
            );
            if (docResult.error) {
                throw docResult.error;
            }

            product.documents = [...(product.documents || []), ...docResult.documents];
            product.updatedAt = new Date().toISOString();
            recalculateProductWarrantyFields(product);

            return {
                success: true,
                data: { product: clone(product) },
            };
        }

        if (method === 'PATCH' && /^\/products\/[^/]+\/documents\/[^/]+$/.test(url)) {
            requireAuth();

            const parts = url.split('/');
            const productId = parts[2];
            const docId = parts[4];

            const store = getProductsStore();
            const product = store.find(item => item._id === productId);

            if (!product) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }

            const document = (product.documents || []).find(doc => doc._id === docId);

            if (!document) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product or document not found');
            }

            const fileName = typeof body.fileName === 'string'
                ? body.fileName.trim()
                : '';

            if (
                !fileName ||
                fileName.length > 255 ||
                fileName === '.' ||
                fileName === '..' ||
                /[<>:"\/\\|?*\u0000-\u001F\u007F]/.test(fileName)
            ) {
                throw createApiError(400, 'VALIDATION_ERROR', 'Invalid file name');
            }

            const getExtension = name => {
                const dot = name.lastIndexOf('.');
                return dot > 0 && dot < name.length - 1
                    ? name.slice(dot).toLowerCase()
                    : '';
            };

            if (getExtension(fileName) !== getExtension(document.fileName)) {
                throw createApiError(
                    400,
                    'VALIDATION_ERROR',
                    'The file extension cannot be changed'
                );
            }

            document.fileName = fileName;
            product.updatedAt = new Date().toISOString();
            recalculateProductWarrantyFields(product);

            return {
                success: true,
                data: { product: clone(product) },
            };
        }

        if (method === 'DELETE' && /^\/products\/[^/]+\/documents\/[^/]+$/.test(url)) {
            const parts = url.split('/');
            const productId = parts[2];
            const docId = parts[4];
            const store = getProductsStore();
            const product = store.find((item) => item._id === productId);
            if (!product) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }

            const docIndex = (product.documents || []).findIndex((d) => d._id === docId);
            if (docIndex === -1) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product or document not found');
            }

            product.documents.splice(docIndex, 1);
            mockBlobStore.delete(`${productId}:${docId}`);
            product.updatedAt = new Date().toISOString();
            recalculateProductWarrantyFields(product);

            return {
                success: true,
                data: { product: clone(product) },
            };
        }

        if (method === 'DELETE' && /^\/products\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getProductsStore();
            const index = store.findIndex((item) => item._id === id);
            if (index === -1) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }

            const [removed] = store.splice(index, 1);
            for (const doc of removed.documents || []) {
                mockBlobStore.delete(`${id}:${doc._id}`);
            }

            return {
                success: true,
                message: 'Product deleted successfully',
            };
        }

        if (method === 'GET' && /^\/products\/[^/]+\/documents\/[^/]+\/file$/.test(url)) {
            const parts = url.split('/');
            const productId = parts[2];
            const docId = parts[4];
            const store = getProductsStore();
            const product = store.find((item) => item._id === productId);
            if (!product) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Product not found');
            }

            const doc = (product.documents || []).find((d) => d._id === docId);
            if (!doc) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Document not found');
            }

            const storedBlob = mockBlobStore.get(`${productId}:${docId}`);
            if (storedBlob) {
                return storedBlob;
            }

            if (doc.mimeType === 'application/pdf') {
                const pdfBytes = createMinimalValidPdfBytes(`${product.name} - ${doc.fileName}`);
                return new Blob([pdfBytes], { type: 'application/pdf' });
            }

            const svg = createSamplePreviewSvg(product.name, doc.fileName);
            return new Blob([svg], { type: 'image/svg+xml' });
        }

        // --- Notifications routes ---
        if (method === 'GET' && url === '/notifications') {
            requireAuth();
            const store = getNotificationsStore();
            return {
                success: true,
                data: {
                    notifications: clone(store),
                },
                meta: {
                    totalCount: store.length,
                    unreadCount: countUnreadNotifications(store),
                },
            };
        }

        if (markAllRead) {
            requireAuth();
            const store = getNotificationsStore();
            let modifiedCount = 0;
            for (const notification of store) {
                if (!notification.isRead) {
                    notification.isRead = true;
                    modifiedCount += 1;
                }
            }
            if (modifiedCount > 0) saveNotificationsStore(store);

            return {
                success: true,
                message: 'All notifications marked as read',
                data: { modifiedCount },
                meta: { unreadCount: 0 },
            };
        }

        if (markOneRead) {
            requireAuth();
            const { isRead = true } = body;
            if (typeof isRead !== 'boolean') {
                throw createApiError(400, 'VALIDATION_ERROR', 'Invalid input data', [
                    { field: 'isRead', message: 'isRead must be a boolean' },
                ]);
            }

            const id = decodeURIComponent(url.split('/')[2]);
            const store = getNotificationsStore();
            const notification = store.find((item) => item._id === id);

            if (!notification) {
                throw createApiError(
                    404,
                    'RESOURCE_NOT_FOUND',
                    'Notification not found'
                );
            }

            if (notification.isRead !== isRead) {
                notification.isRead = isRead;
                saveNotificationsStore(store);
            }

            return {
                success: true,
                message: isRead ? 'Notification marked as read' : 'Notification marked as unread',
                data: {
                    notification: clone(notification),
                },
                meta: { unreadCount: countUnreadNotifications(store) },
            };
        }

        if (method === 'DELETE' && /^\/notifications\/[^/]+$/.test(url)) {
            requireAuth();
            const id = decodeURIComponent(url.split('/')[2]);
            const store = getNotificationsStore();
            const index = store.findIndex((item) => item._id === id);
            if (index === -1) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Notification not found');
            }
            store.splice(index, 1);
            saveNotificationsStore(store);
            return {
                success: true,
                message: 'Notification deleted',
            };
        }

        if (method === 'DELETE' && url === '/notifications') {
            requireAuth();
            const store = getNotificationsStore();
            const deletedCount = store.length;
            saveNotificationsStore([]);
            return {
                success: true,
                message: 'All notifications deleted',
                data: {
                    deletedCount,
                },
            };
        }

        throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Route not found');
    },

    get(url, config = {}) {
        return this.request({ ...config, method: 'GET', url });
    },

    post(url, data, config = {}) {
        return this.request({ ...config, method: 'POST', url, data });
    },

    put(url, data, config = {}) {
        return this.request({ ...config, method: 'PUT', url, data });
    },

    patch(url, data, config = {}) {
        return this.request({ ...config, method: 'PATCH', url, data });
    },

    delete(url, config = {}) {
        return this.request({ ...config, method: 'DELETE', url });
    },
};

export default mockClient;
