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
    if (identifier?.userId) {
        return { userId: identifier.userId };
    }

    if (identifier?.email?.trim()) {
        return { email: normalizeEmail(identifier.email) };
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

const updateSubscriptionById = async (subscriptionId, updateData) => {
    return Subscription.findByIdAndUpdate(
        subscriptionId,
        { $set: updateData },
        UPDATE_OPTIONS
    );
};

const deleteSubscriptionById = async (subscriptionId) => {
    const deleted = await Subscription.findByIdAndDelete(subscriptionId);

    return deleted !== null;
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
    updateFields
) => {
    const matchCondition = getParticipantMatch(identifier);
    const fieldsToSet = {};

    for (const field of PARTICIPANT_FIELDS) {
        if (updateFields[field] !== undefined) {
            fieldsToSet[`participants.$.${field}`] = updateFields[field];
        }
    }

    const filter = {
        _id: subscriptionId,
        participants: {
            $elemMatch: matchCondition,
        },
    };

    if (Object.keys(fieldsToSet).length === 0) {
        return Subscription.findOne(filter);
    }

    return Subscription.findOneAndUpdate(
        filter,
        { $set: fieldsToSet },
        UPDATE_OPTIONS
    );
};

const removeParticipant = async (subscriptionId, identifier) => {
    const matchCondition = getParticipantMatch(identifier);

    return Subscription.findOneAndUpdate(
        {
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
    updateFields = {}
) => {
    return Subscription.findOneAndUpdate(
        {
            _id: subscriptionId,
            status: { $in: ['Trial', 'Introductory'] },
            'offer.endDate': { $lte: now },
        },
        {
            $set: {
                ...updateFields,
                status: 'Active',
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
    hasParticipants = false
) => {
    const setPayload = {
        nextBillingDate: newNextBillingDate,
    };

    if (hasParticipants) {
        setPayload['participants.$[].paymentStatus'] = 'Unpaid';
        setPayload['participants.$[].paidAt'] = null;
    }

    return Subscription.findOneAndUpdate(
        {
            _id: subscriptionId,
            status: { $in: ['Active', 'Introductory'] },
            nextBillingDate: expectedNextBillingDate,
        },
        {
            $set: setPayload,
        },
        UPDATE_OPTIONS
    );
};

const findSubscriptionsBillingBetween = async (startDate, endDate) => {
    return Subscription.find({
        status: { $in: ['Active', 'Introductory'] },
        nextBillingDate: {
            $gte: startDate,
            $lte: endDate,
        },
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

module.exports = {
    createSubscription,
    findSubscriptionById,
    findUserSubscriptions,
    updateSubscriptionById,
    deleteSubscriptionById,
    addParticipants,
    updateParticipant,
    removeParticipant,
    linkPendingInvitationsByEmail,
    resetAllParticipantsPayments,
    transitionExpiredOfferAtomically,
    rolloverSubscriptionCycle,
    findSubscriptionsBillingBetween,
    findSubscriptionsDueForRollover,
    findSubscriptionsOfferEndingBetween,
    findExpiredOffersToTransition,
};
