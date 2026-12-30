const Subscription = require('../models/subscription.model');

const UPDATE_OPTIONS = {
    new: true,
    runValidators: true,
};

const PARTICIPANT_FIELDS = [
    'invitationStatus',
    'paymentStatus',
    'paidAt',
];

const normalizeEmail = (email) => email.trim().toLowerCase();

const getParticipantMatch = (identifier) => {
    const expectedStatus = identifier?.expectedInvitationStatus;
    const statusMatch = expectedStatus === undefined
        ? {}
        : { invitationStatus: expectedStatus };

    if (identifier?.userId) {
        return { userId: identifier.userId, ...statusMatch };
    }

    if (identifier?.email?.trim()) {
        return { email: normalizeEmail(identifier.email), ...statusMatch };
    }

    throw new TypeError('Participant userId or email is required');
};

const createSubscription = async (subscriptionData) => {
    return Subscription.create(subscriptionData);
};

const findSubscriptionById = async (subscriptionId) => {
    return Subscription.findById(subscriptionId)
        .populate('participants.userId', 'name email');
};

const findUserSubscriptions = async (userId) => {
    return Subscription.find({
        hiddenForUserIds: { $ne: userId },
        $or: [
            { ownerUserId: userId },
            {
                participants: {
                    $elemMatch: {
                        userId,
                        invitationStatus: 'Accepted',
                    },
                },
            },
        ],
    })
        .populate('participants.userId', 'name email')
        .sort({ nextBillingDate: 1 });
};

const updateSubscriptionById = async (
    subscriptionId,
    updateData,
    expectedFields = {},
    extraUpdate = {}
) => {
    const updateOperation = {
        ...extraUpdate,
        $set: updateData,
    };

    if (Object.keys(expectedFields).length > 0) {
        return Subscription.findOneAndUpdate(
            {
                ...expectedFields,
                _id: subscriptionId,
            },
            updateOperation,
            UPDATE_OPTIONS
        );
    }

    return Subscription.findByIdAndUpdate(
        subscriptionId,
        updateOperation,
        UPDATE_OPTIONS
    );
};

const deleteSubscriptionById = async (subscriptionId) => {
    const deleted = await Subscription.findByIdAndDelete(subscriptionId);

    return deleted !== null;
};

const hideCanceledSubscriptionForUser = async (
    subscriptionId,
    userId
) => {
    return Subscription.findOneAndUpdate(
        {
            _id: subscriptionId,
            status: 'Canceled',
            $or: [
                { ownerUserId: userId },
                {
                    participants: {
                        $elemMatch: {
                            userId,
                            invitationStatus: 'Accepted',
                        },
                    },
                },
            ],
        },
        {
            $addToSet: {
                hiddenForUserIds: userId,
            },
        },
        UPDATE_OPTIONS
    );
};

const addParticipants = async (subscriptionId, newParticipants) => {
    const emails = newParticipants.map(
        (participant) => normalizeEmail(participant.email)
    );

    const userIds = newParticipants
        .map((participant) => participant.userId)
        .filter(Boolean);

    return Subscription.findOneAndUpdate(
        {
            _id: subscriptionId,
            status: { $ne: 'Canceled' },
            'participants.email': { $nin: emails },
            'participants.userId': { $nin: userIds },
        },
        {
            $push: {
                participants: {
                    $each: newParticipants,
                },
            },
        },
        UPDATE_OPTIONS
    ).populate('participants.userId', 'name email');
};

const updateParticipant = async (
    subscriptionId,
    identifier,
    updateFields,
    expectedFields = {},
    subscriptionFilter = {}
) => {
    const matchCondition = getParticipantMatch(identifier);

    for (const field of ['paymentStatus', 'invitationStatus']) {
        if (expectedFields[field] !== undefined) {
            matchCondition[field] = expectedFields[field];
        }
    }

    const fieldsToSet = {};

    for (const field of PARTICIPANT_FIELDS) {
        if (updateFields[field] !== undefined) {
            fieldsToSet[`participants.$.${field}`] = updateFields[field];
        }
    }

    const filter = {
        ...subscriptionFilter,
        _id: subscriptionId,
        participants: {
            $elemMatch: matchCondition,
        },
    };

    // Payment updates require an active shared subscription.
    if (updateFields.paymentStatus !== undefined) {
        filter['participants.1'] = { $exists: true };
    }

    if (Object.keys(fieldsToSet).length === 0) {
        return Subscription.findOne(filter);
    }

    return Subscription.findOneAndUpdate(
        filter,
        { $set: fieldsToSet },
        UPDATE_OPTIONS
    );
};

const removeParticipant = async (
    subscriptionId,
    identifier,
    expectedFields = {},
    subscriptionFilter = {}
) => {
    const matchCondition = getParticipantMatch(identifier);

    if (expectedFields.invitationStatus !== undefined) {
        matchCondition.invitationStatus = expectedFields.invitationStatus;
    }

    return Subscription.findOneAndUpdate(
        {
            ...subscriptionFilter,
            _id: subscriptionId,
            participants: {
                $elemMatch: matchCondition,
            },
        },
        {
            $pull: {
                participants: matchCondition,
            },
        },
        UPDATE_OPTIONS
    );
};

const linkPendingInvitationsByEmail = async (email, newUserId) => {
    const normalizedEmail = normalizeEmail(email);

    const result = await Subscription.updateMany(
        {
            participants: {
                $elemMatch: {
                    email: normalizedEmail,
                    userId: null,
                },
            },
        },
        {
            $set: {
                'participants.$[elem].userId': newUserId,
            },
        },
        {
            arrayFilters: [
                {
                    'elem.email': normalizedEmail,
                    'elem.userId': null,
                },
            ],
            runValidators: true,
        }
    );

    return result.modifiedCount;
};

const findPendingInvitationsByUserId = async (userId) => {
    return Subscription.find({
        status: { $ne: 'Canceled' },
        participants: {
            $elemMatch: {
                userId,
                invitationStatus: 'Pending',
            },
        },
    })
        .select('_id name price currency status offer participants')
        .lean();
};

const resetAllParticipantsPayments = async (subscriptionId) => {
    return Subscription.findByIdAndUpdate(
        subscriptionId,
        {
            $set: {
                'participants.$[].paymentStatus': 'Unpaid',
                'participants.$[].paidAt': null,
            },
        },
        UPDATE_OPTIONS
    );
};

/**
 * Atomically transitions an expired Trial/Introductory subscription to Active,
 * guarded by status and offer.endDate <= now to prevent concurrent overwrite.
 */
const transitionExpiredOfferAtomically = async (
    subscriptionId,
    now,
    updateFields = {},
    expectedSubscription
) => {
    if (
        !expectedSubscription?.updatedAt ||
        !expectedSubscription.offer
    ) {
        return null;
    }

    return Subscription.findOneAndUpdate(
        {
            _id: subscriptionId,
            status: {
                $eq: expectedSubscription.status,
                $in: ['Trial', 'Introductory'],
            },
            updatedAt: expectedSubscription.updatedAt,
            nextBillingDate: expectedSubscription.nextBillingDate,
            originalBillingDate: expectedSubscription.originalBillingDate,
            frequency: expectedSubscription.frequency,
            'offer.type': expectedSubscription.offer.type,
            'offer.startDate': expectedSubscription.offer.startDate,
            'offer.endDate': {
                $eq: expectedSubscription.offer.endDate,
                $lte: now,
            },
            'offer.frequency': expectedSubscription.offer.frequency ?? null,
            'offer.price': expectedSubscription.offer.price ?? null,
            'offer.currency': expectedSubscription.offer.currency ?? null,
        },
        {
            $set: {
                ...updateFields,
                status: 'Active',
                lastCompletedOffer: expectedSubscription.offer,
                offer: null,
            },
        },
        UPDATE_OPTIONS
    );
};

/**
 * Atomically advances nextBillingDate and resets all participant payments in a single DB write.
 * Guarded by status and previous nextBillingDate to prevent double-rollover or updating canceled subs.
 */
const rolloverSubscriptionCycle = async (
    subscriptionId,
    expectedNextBillingDate,
    newNextBillingDate,
    hasParticipants = false,
    expectedSubscription
) => {
    if (!expectedSubscription?.updatedAt) {
        return null;
    }

    const setPayload = {
        nextBillingDate: newNextBillingDate,
    };

    if (hasParticipants) {
        setPayload['participants.$[].paymentStatus'] = 'Unpaid';
        setPayload['participants.$[].paidAt'] = null;
    }

    const expectedOffer = expectedSubscription.offer;

    const offerFilter = expectedOffer
        ? {
            'offer.type': expectedOffer.type,
            'offer.startDate': expectedOffer.startDate,
            'offer.endDate': expectedOffer.endDate,
            'offer.frequency': expectedOffer.frequency ?? null,
            'offer.price': expectedOffer.price ?? null,
            'offer.currency': expectedOffer.currency ?? null,
        }
        : { offer: null };

    return Subscription.findOneAndUpdate(
        {
            _id: subscriptionId,
            status: {
                $eq: expectedSubscription.status,
                $in: ['Active', 'Introductory'],
            },
            nextBillingDate: expectedNextBillingDate,
            updatedAt: expectedSubscription.updatedAt,
            originalBillingDate: expectedSubscription.originalBillingDate,
            frequency: expectedSubscription.frequency,
            'participants.0': { $exists: hasParticipants },
            ...offerFilter,
        },
        {
            $set: setPayload,
        },
        UPDATE_OPTIONS
    );
};

const findSubscriptionsBillingBetween = async (
    startDate,
    endDate,
    { includeDerivedSchedules = false, includeAllSchedules = false } = {}
) => {
    const nextBillingDate = { $gte: startDate, $lte: endDate };
    const status = { $in: ['Active', 'Introductory'] };

    if (includeAllSchedules) {
        return Subscription.find({
            status,
            $or: [
                { nextBillingDate },
                { originalBillingDate: { $lte: endDate } }
            ]
        });
    }

    if (!includeDerivedSchedules) {
        return Subscription.find({ status, nextBillingDate });
    }

    // The scheduler verifies actual charge dates after this candidate query.
    // A yearly installment or a changed offer may not match nextBillingDate.
    return Subscription.find({
        status,
        $or: [
            { nextBillingDate },
            { frequency: 'yearly', installmentsCount: { $gt: 1 }, originalBillingDate: { $lte: endDate } },
            { 'offer.type': 'introductoryPrice', originalBillingDate: { $lte: endDate } },
            { offer: null, 'lastCompletedOffer.type': 'introductoryPrice', originalBillingDate: { $lte: endDate } },
        ],
    });
};

const findSubscriptionsDueForRollover = async (now) => {
    return Subscription.find({
        status: { $in: ['Active', 'Introductory'] },
        nextBillingDate: { $lte: now },
    });
};

const findSubscriptionsOfferEndingBetween = async (startDate, endDate) => {
    return Subscription.find({
        status: { $in: ['Trial', 'Introductory'] },
        'offer.endDate': {
            $gte: startDate,
            $lte: endDate,
        },
    });
};

const findExpiredOffersToTransition = async (now) => {
    return Subscription.find({
        status: { $in: ['Trial', 'Introductory'] },
        'offer.endDate': { $lte: now },
    });
};

const findAccessibleSubscriptionIds = async (userId, subscriptionIds) => {
    return Subscription.find({
        hiddenForUserIds: { $ne: userId },
        _id: { $in: subscriptionIds },
        $or: [
            { ownerUserId: userId },
            { 'participants.userId': userId },
        ],
    }).distinct('_id');
};

module.exports = {
    findAccessibleSubscriptionIds,
    createSubscription,
    findSubscriptionById,
    findUserSubscriptions,
    updateSubscriptionById,
    deleteSubscriptionById,
    hideCanceledSubscriptionForUser,
    addParticipants,
    updateParticipant,
    removeParticipant,
    linkPendingInvitationsByEmail,
    findPendingInvitationsByUserId,
    resetAllParticipantsPayments,
    transitionExpiredOfferAtomically,
    rolloverSubscriptionCycle,
    findSubscriptionsBillingBetween,
    findSubscriptionsDueForRollover,
    findSubscriptionsOfferEndingBetween,
    findExpiredOffersToTransition,
};
