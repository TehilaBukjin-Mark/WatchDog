import {
    mockUserResponse,
    mockAuthResponse,
    mockSubscriptionsResponse,
    mockProductsResponse,
    mockNotificationsResponse,
} from './mockData.js';
import { TOKEN_STORAGE_KEY } from '../constants/auth.constants.js';
import {
    MAX_PRODUCT_DOCUMENTS,
    MAX_FILE_SIZE_BYTES,
    ALLOWED_DOCUMENT_MIME_TYPES,
    ALLOWED_IMAGE_MIME_TYPES,
} from '../constants/product.constants.js';
import { calculateWarrantyEndDateFromDuration } from '../utils/products.utils.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const MOCK_EXCHANGE_RATE_USD_TO_ILS = 3.65;
const MOCK_REFERENCE_DATE = new Date('2026-12-15T00:00:00.000Z');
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

function getEffectiveMockUser() {
    try {
        const raw = localStorage.getItem('watchdog_mock_user');
        if (raw) {
            const parsed = JSON.parse(raw);
            return { ...clone(mockUserResponse.data.user), ...parsed };
        }
    } catch {
        // ignore storage errors
    }
    return clone(mockUserResponse.data.user);
}

function saveMockUser(user) {
    try {
        localStorage.setItem('watchdog_mock_user', JSON.stringify(user));
    } catch {
        // ignore storage errors
    }
}

let inMemorySubStateOverride = null;
let inMemoryProdStateOverride = null;
let mockSubscriptionsStore = null;
let mockProductsStore = null;
let mockNotificationsStore = null;
const mockBlobStore = new Map();

function buildDefaultSubscriptionsStore() {
    const subs = clone(mockSubscriptionsResponse.data.subscriptions);
    return subs.map((sub) => {
        if (sub._id === '674f20001122334455667788') {
            return {
                ...sub,
                participants: [
                    {
                        _id: 'part-owner-1',
                        userId: '674f1a2b3c4d5e6f7a8b9c01',
                        email: 'ayala@example.com',
                        name: 'אילה כהן',
                        isOwner: true,
                        status: 'Accepted',
                        paymentStatus: 'Paid',
                        shareAmount: 23.3,
                    },
                    {
                        _id: 'part-member-2',
                        userId: '674f1a2b3c4d5e6f7a8b9c02',
                        email: 'dana@example.com',
                        name: 'דנה לוי',
                        isOwner: false,
                        status: 'Accepted',
                        paymentStatus: 'Paid',
                        shareAmount: 23.3,
                    },
                    {
                        _id: 'part-member-3',
                        userId: '674f1a2b3c4d5e6f7a8b9c03',
                        email: 'noa@example.com',
                        name: 'נועה מזרחי',
                        isOwner: false,
                        status: 'Accepted',
                        paymentStatus: 'Pending',
                        shareAmount: 23.3,
                    },
                ],
            };
        }

        if (sub._id === '674f20001122334455667794') {
            return {
                ...sub,
                participants: [
                    {
                        _id: 'part-owner-9',
                        userId: '674f1a2b3c4d5e6f7a8b9c09',
                        email: 'omer@example.com',
                        name: 'עומר ברק',
                        isOwner: true,
                        status: 'Accepted',
                        paymentStatus: 'Paid',
                        shareAmount: 19.95,
                    },
                    {
                        _id: 'part-member-1',
                        userId: '674f1a2b3c4d5e6f7a8b9c01',
                        email: 'ayala@example.com',
                        name: 'אילה כהן',
                        isOwner: false,
                        status: 'Accepted',
                        paymentStatus: 'Paid',
                        shareAmount: 19.95,
                    },
                ],
            };
        }

        return {
            ...sub,
            participants: [],
        };
    });
}

function buildDefaultProductsStore() {
    return clone(mockProductsResponse.data.products);
}

function buildDefaultNotificationsStore() {
    return clone(mockNotificationsResponse.data.notifications);
}

function getSubscriptionsStore() {
    if (!mockSubscriptionsStore) {
        mockSubscriptionsStore = buildDefaultSubscriptionsStore();
    }
    return mockSubscriptionsStore;
}

function getProductsStore() {
    if (!mockProductsStore) {
        mockProductsStore = buildDefaultProductsStore();
    }
    return mockProductsStore;
}

function getNotificationsStore() {
    if (!mockNotificationsStore) {
        mockNotificationsStore = buildDefaultNotificationsStore();
    }
    return mockNotificationsStore;
}

export function resetMockStore() {
    mockSubscriptionsStore = buildDefaultSubscriptionsStore();
    mockProductsStore = buildDefaultProductsStore();
    mockNotificationsStore = buildDefaultNotificationsStore();
    mockBlobStore.clear();
    inMemorySubStateOverride = null;
    inMemoryProdStateOverride = null;
    try {
        localStorage.removeItem('watchdog_mock_sub_state');
        localStorage.removeItem('watchdog_mock_prod_state');
    } catch {
        // ignore storage errors
    }
}

export function setMockSubscriptionState(state) {
    inMemorySubStateOverride = state ?? null;
    try {
        if (!state) {
            localStorage.removeItem('watchdog_mock_sub_state');
        } else {
            localStorage.setItem('watchdog_mock_sub_state', state);
        }
    } catch {
        // ignore storage errors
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

function getSimulatedSubState() {
    try {
        const stored = localStorage.getItem('watchdog_mock_sub_state');
        if (stored) return stored;
    } catch {
        // ignore storage errors
    }
    return inMemorySubStateOverride;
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

function addMonthsClampedUtc(anchorDate, monthsToAdd) {
    const targetMonthIndex = anchorDate.getUTCMonth() + monthsToAdd;
    const year = anchorDate.getUTCFullYear() + Math.floor(targetMonthIndex / 12);
    const month = ((targetMonthIndex % 12) + 12) % 12;
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
    const day = Math.min(anchorDate.getUTCDate(), lastDay);
    return new Date(Date.UTC(year, month, day));
}

function computeNextBillingDateFromOriginal(originalBillingDate, frequency, refDate = MOCK_REFERENCE_DATE) {
    const anchor = getUtcDayStart(originalBillingDate);
    if (!anchor) return refDate.toISOString();

    const refStart = getUtcDayStart(refDate);
    if (anchor.getTime() >= refStart.getTime()) {
        return anchor.toISOString();
    }

    if (frequency === 'weekly') {
        const diffDays = Math.floor((refStart.getTime() - anchor.getTime()) / MS_PER_DAY);
        const steps = Math.floor(diffDays / 7) + 1;
        return new Date(anchor.getTime() + steps * 7 * MS_PER_DAY).toISOString();
    }

    const stepMonths = frequency === 'yearly' ? 12 : 1;
    let monthsDiff =
        (refStart.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
        (refStart.getUTCMonth() - anchor.getUTCMonth());

    if (monthsDiff < 0) monthsDiff = 0;
    let steps = Math.floor(monthsDiff / stepMonths);
    let candidate = addMonthsClampedUtc(anchor, steps * stepMonths);

    while (candidate.getTime() < refStart.getTime()) {
        steps += 1;
        candidate = addMonthsClampedUtc(anchor, steps * stepMonths);
    }

    return candidate.toISOString();
}

function countWeeklyOccurrencesInMonth(anchorDate, year, month) {
    const monthStart = new Date(Date.UTC(year, month, 1));
    const nextMonthStart = new Date(Date.UTC(year, month + 1, 1));

    let firstOccurrence = anchorDate;
    if (anchorDate.getTime() < monthStart.getTime()) {
        const diffDays = Math.ceil((monthStart.getTime() - anchorDate.getTime()) / MS_PER_DAY);
        const weeks = Math.ceil(diffDays / 7);
        firstOccurrence = new Date(anchorDate.getTime() + weeks * 7 * MS_PER_DAY);
    }

    let count = 0;
    for (let cursor = firstOccurrence; cursor.getTime() < nextMonthStart.getTime(); ) {
        count += 1;
        cursor = new Date(cursor.getTime() + 7 * MS_PER_DAY);
    }
    return count;
}

function isInCurrentMonth(dateObj, refDate = MOCK_REFERENCE_DATE) {
    return (
        dateObj &&
        dateObj.getUTCFullYear() === refDate.getUTCFullYear() &&
        dateObj.getUTCMonth() === refDate.getUTCMonth()
    );
}

function recalculateShares(sub) {
    const activePrice = Number(sub.price || 0);

    sub.totalActivePrice = Number(activePrice.toFixed(2));

    const acceptedParticipants = (sub.participants || []).filter((p) => p.status === 'Accepted');
    if (sub.isShared && acceptedParticipants.length > 0) {
        const count = acceptedParticipants.length;
        const totalCents = Math.round(activePrice * 100);
        const baseCents = Math.floor(totalCents / count);
        const remainderCents = totalCents % count;

        for (const p of sub.participants) {
            if (p.status !== 'Accepted') {
                p.shareAmount = 0;
                continue;
            }
            const shareCents = p.isOwner ? baseCents + remainderCents : baseCents;
            p.shareAmount = Number((shareCents / 100).toFixed(2));
        }

        const currentUserParticipant =
            acceptedParticipants.find((p) => p.userId === '674f1a2b3c4d5e6f7a8b9c01') ||
            acceptedParticipants.find((p) => p.isOwner);
        sub.personalShare = currentUserParticipant
            ? currentUserParticipant.shareAmount
            : Number(((baseCents + remainderCents) / 100).toFixed(2));
    } else {
        sub.personalShare = sub.totalActivePrice;
    }
}

function recalculateSubscriptionDerivedFields(sub) {
    recalculateShares(sub);

    if (sub.status === 'Canceled') {
        sub.nextBillingDate = null;
        sub.currentMonthExpectedILS = 0;
        return;
    }

    const refStart = getUtcDayStart(MOCK_REFERENCE_DATE);

    if (sub.status === 'Trial') {
        const offerEnd = getUtcDayStart(sub.offer?.endDate);
        if (offerEnd) {
            sub.nextBillingDate = offerEnd.toISOString();
        }
        sub.currentMonthExpectedILS = 0;
        return;
    }

    const rate = sub.currency === 'USD' ? MOCK_EXCHANGE_RATE_USD_TO_ILS : 1;
    const shareILS = sub.personalShare * rate;
    const anchor = getUtcDayStart(sub.originalBillingDate) || refStart;

    if (sub.frequency === 'weekly') {
        const count = countWeeklyOccurrencesInMonth(
            anchor,
            refStart.getUTCFullYear(),
            refStart.getUTCMonth()
        );
        sub.currentMonthExpectedILS = Number((shareILS * count).toFixed(2));
        return;
    }

    if (sub.frequency === 'yearly') {
        const installments = Math.max(1, Number(sub.installmentsCount) || 1);
        if (installments > 1) {
            const monthsSinceStart =
                (refStart.getUTCFullYear() - anchor.getUTCFullYear()) * 12 +
                (refStart.getUTCMonth() - anchor.getUTCMonth());
            if (monthsSinceStart >= 0 && monthsSinceStart < installments) {
                sub.currentMonthExpectedILS = Number((shareILS / installments).toFixed(2));
            } else {
                sub.currentMonthExpectedILS = 0;
            }
        } else {
            const nextBill = getUtcDayStart(sub.nextBillingDate) || anchor;
            sub.currentMonthExpectedILS = isInCurrentMonth(nextBill, MOCK_REFERENCE_DATE)
                ? Number(shareILS.toFixed(2))
                : 0;
        }
        return;
    }

    const firstChargeMonth = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
    const currentMonth = new Date(Date.UTC(refStart.getUTCFullYear(), refStart.getUTCMonth(), 1));
    sub.currentMonthExpectedILS =
        currentMonth.getTime() >= firstChargeMonth.getTime()
            ? Number(shareILS.toFixed(2))
            : 0;
}

function normalizeOfferInput(offerInput, originalBillingDate) {
    if (offerInput === undefined || offerInput === null) {
        return { error: null, offer: null };
    }

    if (typeof offerInput !== 'object' || Array.isArray(offerInput)) {
        return {
            error: createApiError(400, 'VALIDATION_ERROR', 'פרטי מבצע אינם תקינים', [
                { field: 'offer', message: 'Offer must be an object or null' },
            ]),
        };
    }

    const { type, endDate, durationDays, price } = offerInput;
    if (!['freeTrial', 'introductoryPrice'].includes(type)) {
        return {
            error: createApiError(400, 'VALIDATION_ERROR', 'סוג מבצע לא חוקי', [
                { field: 'offer.type', message: 'Offer type must be freeTrial or introductoryPrice' },
            ]),
        };
    }

    const hasEndDate = endDate !== undefined && endDate !== null && endDate !== '';
    const hasDuration = durationDays !== undefined && durationDays !== null && durationDays !== '';

    if (hasEndDate === hasDuration) {
        return {
            error: createApiError(
                400,
                'VALIDATION_ERROR',
                'יש להזין תאריך סיום מבצע או משך בימים (אך לא שניהם)',
                [{ field: 'offer', message: 'Provide either endDate or durationDays' }]
            ),
        };
    }

    let resolvedEndDate;
    if (hasEndDate) {
        const parsed = getUtcDayStart(endDate);
        if (!parsed) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'תאריך סיום מבצע אינו תקין', [
                    { field: 'offer.endDate', message: 'Invalid offer endDate' },
                ]),
            };
        }
        resolvedEndDate = parsed.toISOString();
    } else {
        const parsedDays = Number(durationDays);
        if (!Number.isSafeInteger(parsedDays) || parsedDays <= 0) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'משך המבצע בימים חייב להיות מספר שלם חיובי', [
                    { field: 'offer.durationDays', message: 'durationDays must be a positive integer' },
                ]),
            };
        }
        const anchor = getUtcDayStart(originalBillingDate) || getUtcDayStart(MOCK_REFERENCE_DATE);
        resolvedEndDate = new Date(anchor.getTime() + parsedDays * MS_PER_DAY).toISOString();
    }

    let resolvedOfferPrice = 0;
    if (type === 'introductoryPrice') {
        const parsedPrice = Number(price);
        if (price === undefined || price === null || price === '' || !Number.isFinite(parsedPrice) || parsedPrice < 0) {
            return {
                error: createApiError(400, 'VALIDATION_ERROR', 'מחיר מבצע חייב להיות מספר אי-שלילי', [
                    { field: 'offer.price', message: 'Introductory price must be >= 0' },
                ]),
            };
        }
        resolvedOfferPrice = Number(parsedPrice.toFixed(2));
    }

    return {
        error: null,
        offer: {
            type,
            endDate: resolvedEndDate,
            price: resolvedOfferPrice,
        },
    };
}

function buildSubscriptionsSummary(subs) {
    let totalExpectedILS = 0;
    const counts = {
        active: 0,
        trial: 0,
        introductory: 0,
        canceled: 0,
        shared: 0,
    };

    for (const sub of subs) {
        if (sub.status !== 'Canceled') {
            totalExpectedILS += Number(sub.currentMonthExpectedILS || 0);
        }
        if (sub.status === 'Active') counts.active += 1;
        if (sub.status === 'Trial') counts.trial += 1;
        if (sub.status === 'Introductory') counts.introductory += 1;
        if (sub.status === 'Canceled') counts.canceled += 1;
        if (sub.isShared) counts.shared += 1;
    }

    return {
        totalExpectedILS: Number(totalExpectedILS.toFixed(2)),
        exchangeRateUSDToILS: MOCK_EXCHANGE_RATE_USD_TO_ILS,
        counts,
    };
}

function stripListOnlyFields(sub) {
    const copy = clone(sub);
    delete copy.participants;
    return copy;
}

// --- Products Mock Helpers ---

function recalculateProductWarrantyFields(product) {
    const endDay = getUtcDayStart(product.warrantyEndDate);
    const refDay = getUtcDayStart(MOCK_REFERENCE_DATE);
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
0000000000 65535 f 
0000000009 00000 n 
0000000058 00000 n 
0000000115 00000 n 
0000000241 00000 n 
0000000340 00000 n 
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

const mockClient = {
    async request(config = {}) {
        const method = (config.method || 'GET').toUpperCase();
        const url = config.url || '';
        const body = config.data || {};
        const params = config.params || {};

        await new Promise((resolve) => setTimeout(resolve, 120));

        const requireAuth = () => {
            const token = localStorage.getItem(TOKEN_STORAGE_KEY);
            if (!token) {
                throw createApiError(401, 'UNAUTHORIZED', 'נדרש טוקן אימות');
            }
        };

        // --- Auth routes ---
        if (method === 'POST' && url === '/auth/login') {
            if (!body.email || !body.password) {
                throw createApiError(400, 'VALIDATION_ERROR', 'נא להזין אימייל וסיסמה', [
                    { field: 'email', message: 'Email and password are required' },
                ]);
            }
            if (body.password === 'wrongpassword') {
                throw createApiError(401, 'INVALID_CREDENTIALS', 'אימייל או סיסמה שגויים');
            }
            const user = { ...getEffectiveMockUser(), email: body.email };
            saveMockUser(user);
            return {
                success: true,
                data: { token: mockAuthResponse.data.token, user },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/auth/register') {
            if (body.email === 'taken@example.com') {
                throw createApiError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת האימייל כבר קיימת במערכת', [
                    { field: 'email', message: 'Email already exists' },
                ]);
            }
            const user = {
                ...clone(mockUserResponse.data.user),
                name: body.name || 'משתמש חדש',
                email: body.email || 'user@example.com',
                pendingEmail: null,
            };
            saveMockUser(user);
            return {
                success: true,
                data: { token: mockAuthResponse.data.token, user },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/auth/forgot-password') {
            return {
                success: true,
                data: {
                    message: 'אם קיים חשבון המשויך לכתובת שהוזנה, נשלח אליו קישור לאיפוס סיסמה.',
                },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/auth/reset-password') {
            if (!body.token || body.token === 'invalid-token') {
                throw createApiError(400, 'INVALID_OR_EXPIRED_TOKEN', 'הקישור לאיפוס הסיסמה אינו תקין או שפג תוקפו');
            }
            return {
                success: true,
                data: { message: 'הסיסמה אופסה בהצלחה' },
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
            const current = getEffectiveMockUser();
            const updated = {
                ...current,
                ...(body.name !== undefined ? { name: body.name.trim() } : {}),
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
                throw createApiError(401, 'INVALID_CREDENTIALS', 'הסיסמה הנוכחית שגויה');
            }
            return {
                success: true,
                data: { message: 'הסיסמה עודכנה בהצלחה' },
                meta: {},
            };
        }

        if (method === 'POST' && url === '/users/me/email-change') {
            requireAuth();
            if (body.currentPassword === 'wrongpassword') {
                throw createApiError(401, 'INVALID_CREDENTIALS', 'הסיסמה הנוכחית שגויה');
            }
            if (body.newEmail === 'taken@example.com') {
                throw createApiError(409, 'EMAIL_ALREADY_EXISTS', 'כתובת האימייל החדשה כבר בשימוש');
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
                throw createApiError(400, 'INVALID_OR_EXPIRED_TOKEN', 'קישור האימות אינו תקין או שפג תוקפו');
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
        if (method === 'GET' && url === '/subscriptions') {
            const simState = getSimulatedSubState();
            if (simState === 'error') {
                throw createApiError(500, 'INTERNAL_SERVER_ERROR', 'אירעה שגיאה בטעינת רשימת המנויים (הדמיית שרת)');
            }
            if (simState === 'empty') {
                return {
                    success: true,
                    data: { subscriptions: [] },
                    meta: {
                        summary: {
                            totalExpectedILS: 0,
                            exchangeRateUSDToILS: MOCK_EXCHANGE_RATE_USD_TO_ILS,
                            counts: { active: 0, trial: 0, introductory: 0, canceled: 0, shared: 0 },
                        },
                    },
                };
            }

            const store = getSubscriptionsStore();
            for (const sub of store) {
                recalculateSubscriptionDerivedFields(sub);
            }

            let filtered = [...store];
            if (params.status) {
                filtered = filtered.filter((s) => s.status === params.status);
            }
            if (params.category) {
                filtered = filtered.filter((s) => s.category === params.category);
            }
            if (params.search) {
                const q = String(params.search).toLowerCase();
                filtered = filtered.filter(
                    (s) =>
                        s.name.toLowerCase().includes(q) ||
                        (s.notes && s.notes.toLowerCase().includes(q))
                );
            }

            return {
                success: true,
                data: {
                    subscriptions: filtered.map(stripListOnlyFields),
                },
                meta: {
                    summary: buildSubscriptionsSummary(store),
                },
            };
        }

        if (method === 'GET' && /^\/subscriptions\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getSubscriptionsStore();
            const sub = store.find((item) => item._id === id);
            if (!sub) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'המנוי המבוקש לא נמצא');
            }
            recalculateSubscriptionDerivedFields(sub);
            return {
                success: true,
                data: clone(sub),
            };
        }

        if (method === 'POST' && url === '/subscriptions') {
            if (!body.name || !String(body.name).trim()) {
                throw createApiError(400, 'VALIDATION_ERROR', 'שם המנוי הוא שדה חובה', [
                    { field: 'name', message: 'Subscription name is required' },
                ]);
            }
            const parsedPrice = Number(body.price);
            if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
                throw createApiError(400, 'VALIDATION_ERROR', 'מחיר המנוי חייב להיות מספר אי-שלילי', [
                    { field: 'price', message: 'Price must be non-negative' },
                ]);
            }

            const { error: offerError, offer: normalizedOffer } = normalizeOfferInput(
                body.offer,
                body.originalBillingDate
            );
            if (offerError) {
                throw offerError;
            }

            let status = 'Active';
            if (normalizedOffer?.type === 'freeTrial') status = 'Trial';
            if (normalizedOffer?.type === 'introductoryPrice') status = 'Introductory';

            const frequency = body.frequency || 'monthly';
            const installmentsCount =
                frequency === 'yearly' ? Math.max(1, Number(body.installmentsCount) || 1) : 1;

            const newSub = {
                _id: `674f2${Date.now().toString(16)}`,
                name: String(body.name).trim(),
                category: body.category || 'Other',
                price: Number(parsedPrice.toFixed(2)),
                currency: body.currency || 'ILS',
                frequency,
                installmentsCount,
                status,
                offer: normalizedOffer,
                originalBillingDate: body.originalBillingDate || MOCK_REFERENCE_DATE.toISOString(),
                nextBillingDate:
                    normalizedOffer?.type === 'freeTrial'
                        ? normalizedOffer.endDate
                        : computeNextBillingDateFromOriginal(body.originalBillingDate, frequency),
                isShared: false,
                isOwner: true,
                totalActivePrice: Number(parsedPrice.toFixed(2)),
                personalShare: Number(parsedPrice.toFixed(2)),
                currentMonthExpectedILS: 0,
                notes: body.notes || '',
                participants: [],
                createdAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
            };

            recalculateSubscriptionDerivedFields(newSub);
            const store = getSubscriptionsStore();
            store.unshift(newSub);

            return {
                success: true,
                data: clone(newSub),
            };
        }

        if (method === 'PUT' && /^\/subscriptions\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getSubscriptionsStore();
            const sub = store.find((item) => item._id === id);
            if (!sub) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'המנוי המבוקש לא נמצא');
            }
            if (!sub.isOwner) {
                throw createApiError(403, 'NOT_SUBSCRIPTION_OWNER', 'רק בעל המנוי רשאי לערוך מנוי משותף');
            }

            if (body.name !== undefined) {
                if (!String(body.name).trim()) {
                    throw createApiError(400, 'VALIDATION_ERROR', 'שם המנוי הוא שדה חובה', [
                        { field: 'name', message: 'Subscription name is required' },
                    ]);
                }
                sub.name = String(body.name).trim();
            }
            if (body.category !== undefined) sub.category = body.category;
            if (body.price !== undefined) {
                const parsedPrice = Number(body.price);
                if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
                    throw createApiError(400, 'VALIDATION_ERROR', 'מחיר המנוי חייב להיות מספר אי-שלילי', [
                        { field: 'price', message: 'Price must be non-negative' },
                    ]);
                }
                sub.price = Number(parsedPrice.toFixed(2));
            }
            if (body.currency !== undefined) sub.currency = body.currency;
            if (body.frequency !== undefined) {
                sub.frequency = body.frequency;
                if (body.frequency !== 'yearly') sub.installmentsCount = 1;
            }
            if (body.installmentsCount !== undefined) {
                sub.installmentsCount =
                    sub.frequency === 'yearly' ? Math.max(1, Number(body.installmentsCount) || 1) : 1;
            }
            if (body.originalBillingDate !== undefined) {
                sub.originalBillingDate = body.originalBillingDate;
                if (sub.status !== 'Canceled') {
                    sub.nextBillingDate = computeNextBillingDateFromOriginal(
                        sub.originalBillingDate,
                        sub.frequency
                    );
                }
            }
            if (body.notes !== undefined) sub.notes = body.notes;

            if (body.offer !== undefined) {
                const { error: offerError, offer: normalizedOffer } = normalizeOfferInput(
                    body.offer,
                    sub.originalBillingDate
                );
                if (offerError) {
                    throw offerError;
                }
                sub.offer = normalizedOffer;
                if (sub.status !== 'Canceled') {
                    if (normalizedOffer?.type === 'freeTrial') {
                        sub.status = 'Trial';
                    } else if (normalizedOffer?.type === 'introductoryPrice') {
                        sub.status = 'Introductory';
                    } else {
                        sub.status = 'Active';
                        sub.nextBillingDate = computeNextBillingDateFromOriginal(
                            sub.originalBillingDate,
                            sub.frequency
                        );
                    }
                }
            }

            sub.updatedAt = new Date().toISOString();
            recalculateSubscriptionDerivedFields(sub);

            return {
                success: true,
                data: clone(sub),
            };
        }

        if (method === 'PATCH' && /^\/subscriptions\/[^/]+\/cancel$/.test(url)) {
            const id = url.split('/')[2];
            const store = getSubscriptionsStore();
            const sub = store.find((item) => item._id === id);
            if (!sub) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'המנוי המבוקש לא נמצא');
            }
            if (!sub.isOwner) {
                throw createApiError(403, 'NOT_SUBSCRIPTION_OWNER', 'רק בעל המנוי רשאי לבטל מנוי משותף');
            }
            if (sub.status === 'Canceled') {
                throw createApiError(409, 'SUBSCRIPTION_ALREADY_CANCELED', 'המנוי כבר בוטל בעבר');
            }

            sub.status = 'Canceled';
            sub.nextBillingDate = null;
            sub.currentMonthExpectedILS = 0;
            sub.updatedAt = new Date().toISOString();

            return {
                success: true,
                data: clone(sub),
            };
        }

        if (method === 'DELETE' && /^\/subscriptions\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getSubscriptionsStore();
            const index = store.findIndex((item) => item._id === id);
            if (index === -1) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'המנוי המבוקש לא נמצא');
            }
            if (!store[index].isOwner) {
                throw createApiError(403, 'NOT_SUBSCRIPTION_OWNER', 'רק בעל המנוי רשאי למחוק מנוי משותף');
            }

            store.splice(index, 1);
            return {
                success: true,
                message: 'המנוי נמחק בהצלחה',
            };
        }

        // --- Products routes ---
        if (method === 'GET' && url === '/products') {
            const simState = getSimulatedProdState();
            if (simState === 'error') {
                throw createApiError(500, 'INTERNAL_SERVER_ERROR', 'אירעה שגיאה בטעינת רשימת המוצרים (הדמיית שרת)');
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
            const store = getNotificationsStore();
            return {
                success: true,
                data: {
                    notifications: clone(store),
                },
                meta: {
                    totalCount: store.length,
                },
            };
        }

        if (method === 'DELETE' && /^\/notifications\/[^/]+$/.test(url)) {
            const id = url.split('/')[2];
            const store = getNotificationsStore();
            const index = store.findIndex((item) => item._id === id);
            if (index === -1) {
                throw createApiError(404, 'RESOURCE_NOT_FOUND', 'Notification not found');
            }
            store.splice(index, 1);
            return {
                success: true,
                message: 'ההתראה נמחקה',
            };
        }

        if (method === 'DELETE' && url === '/notifications') {
            const store = getNotificationsStore();
            const deletedCount = store.length;
            store.splice(0, store.length);
            return {
                success: true,
                message: 'כל ההתראות נמחקו',
                data: {
                    deletedCount,
                },
            };
        }

        throw createApiError(404, 'RESOURCE_NOT_FOUND', `הנתיב ${method} ${url} לא נמצא`);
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