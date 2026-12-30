const mongoose = require('mongoose');
const subscriptionRepository = require('../../repositories/subscription.repository');
const userRepository = require('../../repositories/user.repository');
const { AppError } = require('../../utils/AppError');
const { roundAmount, convertToILS } = require('../../utils/currency');
const { notifyParticipantsSafely } = require(
  '../../services-shared/shared-notification.service'
);

const extractIdString = (value) => {
  if (!value) {
    return null;
  }
  if (typeof value === 'object' && value._id) {
    return String(value._id);
  }
  return String(value);
};

const ensureValidObjectId = (id) => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid subscription ID');
  }
};

/**
 * Calculates the cost split between registered
 * participants with Accepted invitation status.
 * The owner receives the rounding remainder.
 */
function calculateCostSplit(totalActivePrice, participants) {
  const totalCents = Math.round(Number(totalActivePrice || 0) * 100);
  const plainParticipants = participants.map((participant) =>
    typeof participant.toObject === 'function'
      ? participant.toObject()
      : participant
  );

  const acceptedParticipants = plainParticipants.filter(
    (participant) =>
      participant.userId != null &&
      participant.invitationStatus === 'Accepted'
  );

  const acceptedCount = acceptedParticipants.length;

  if (acceptedCount === 0) {
    return plainParticipants.map((participant) => ({
      ...participant,
      shareAmount: 0,
    }));
  }

  const shareCents = Math.floor(totalCents / acceptedCount);
  const remainderCents = totalCents % acceptedCount;

  return plainParticipants.map((participant) => {
    const isEligible =
      participant.userId != null &&
      participant.invitationStatus === 'Accepted';

    if (!isEligible) {
      return {
        ...participant,
        shareAmount: 0,
      };
    }

    const participantCents = participant.isOwner
      ? shareCents + remainderCents
      : shareCents;

    return {
      ...participant,
      shareAmount: participantCents / 100,
    };
  });
}

const isInvitedParticipant = (participant) =>
  participant.invitationStatus === 'Accepted' ||
  participant.invitationStatus === 'Pending';

/**
 * Estimated equal split across invited participants who have not declined.
 * Pending people are included here only. Active billing still uses
 * calculateCostSplit, which leaves pending shares at 0.
 */
function calculateEstimatedSplit(totalActivePrice, participants) {
  const totalCents = Math.round(Number(totalActivePrice || 0) * 100);
  const plainParticipants = participants.map((participant) =>
    typeof participant.toObject === 'function'
      ? participant.toObject()
      : participant
  );

  const invitedParticipants = plainParticipants.filter(isInvitedParticipant);
  const invitedCount = invitedParticipants.length;

  if (invitedCount === 0) {
    return plainParticipants.map((participant) => ({
      ...participant,
      estimatedShareAmount: 0,
    }));
  }

  const shareCents = Math.floor(totalCents / invitedCount);
  const remainderCents = totalCents % invitedCount;

  return plainParticipants.map((participant) => {
    if (!isInvitedParticipant(participant)) {
      return {
        ...participant,
        estimatedShareAmount: 0,
      };
    }

    const participantCents = participant.isOwner
      ? shareCents + remainderCents
      : shareCents;

    return {
      ...participant,
      estimatedShareAmount: participantCents / 100,
    };
  });
}

const formatPlanTotal = (currency, amount) =>
  `${currency} ${Number(amount || 0).toFixed(2)}`;

const buildSharedInviteMessage = (name, formattedTotal) =>
  `You have been invited to join the shared subscription ${name} (total ${formattedTotal}, split equally among participants).`;

const buildSharedInviteContent = (subscription, now = new Date()) => {
  const { getActiveBillingTerms } = require('../subscriptions/subscription.service');
  const terms = getActiveBillingTerms(subscription, now);
  const formattedTotal = formatPlanTotal(
    terms.currency || subscription.currency || 'ILS',
    terms.price
  );

  return {
    subscriptionName: subscription.name,
    formattedTotal,
    message: buildSharedInviteMessage(subscription.name, formattedTotal),
  };
};

const buildNormalizedParticipantsWithSplit = (subscription, totalActivePrice) => {
  const rawParticipants = Array.isArray(subscription.participants)
    ? subscription.participants
    : [];
  const ownerIdStr = extractIdString(subscription.ownerUserId);

  const normalized = rawParticipants.map((p) => {
    const participantUserId = extractIdString(p.userId);
    const participantName =
      p.userId && typeof p.userId === 'object' && p.userId.name
        ? p.userId.name
        : null;

    return {
      userId: participantUserId,
      name: participantName,
      email: p.email,
      isOwner: participantUserId !== null && participantUserId === ownerIdStr,
      invitationStatus: p.invitationStatus,
      paymentStatus: p.paymentStatus,
      paidAt: p.paidAt || null,
    };
  });

  if (normalized.length === 0) {
    return [];
  }

  return calculateCostSplit(totalActivePrice, normalized);
};

const formatSharedSubscriptionResponse = (
  subscription,
  currentUserId,
  now = new Date()
) => {
  const { formatSubscriptionResponse } =
    require('../subscriptions/subscription.service');

  return formatSubscriptionResponse(subscription, currentUserId, now);
};

const ensureSubscriptionAcceptsInvitations = (subscription) => {
  if (!subscription) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }
  if (subscription.status === 'Canceled') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Cannot add participants to a canceled subscription'
    );
  }
};

const addParticipants = async (
  subscriptionId,
  ownerUserId,
  emails,
  now = new Date()
) => {
  ensureValidObjectId(subscriptionId);

  if (!Array.isArray(emails) || emails.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Provide at least one email address'
    );
  }

  const subscription = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!subscription) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }

  if (extractIdString(subscription.ownerUserId) !== String(ownerUserId)) {
    throw new AppError(
      403,
      'NOT_SUBSCRIPTION_OWNER',
      'Only the subscription owner can invite participants'
    );
  }

  ensureSubscriptionAcceptsInvitations(subscription);

  const ownerUser = await userRepository.findUserById(ownerUserId);
  if (!ownerUser) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription owner not found');
  }

  const ownerEmailNormalized = ownerUser.email.trim().toLowerCase();
  const normalizedEmails = [
    ...new Set(
      emails
        .filter((email) => typeof email === 'string' && email.trim().length > 0)
        .map((email) => email.trim().toLowerCase())
    ),
  ];

  if (normalizedEmails.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Provide at least one valid email address'
    );
  }

  const existingParticipants = Array.isArray(subscription.participants)
    ? subscription.participants
    : [];
  const existingEmailSet = new Set(
    existingParticipants.map((p) => p.email.trim().toLowerCase())
  );

  for (const email of normalizedEmails) {
    if (email === ownerEmailNormalized) {
      throw new AppError(
        400,
        'SELF_INVITATION_NOT_ALLOWED',
        'You cannot invite yourself.'
      );
    }

    if (existingEmailSet.has(email)) {
      throw new AppError(
        409,
        'PARTICIPANT_ALREADY_EXISTS',
        `A participant with email ${email} is already in the subscription`
      );
    }
  }

  const participantsToAdd = [];

  // If converting a personal subscription into a shared one, include the owner first
  if (existingParticipants.length === 0) {
    participantsToAdd.push({
      userId: ownerUser._id,
      email: ownerEmailNormalized,
      invitationStatus: 'Accepted',
      paymentStatus: 'Unpaid',
      paidAt: null,
    });
  }

  for (const email of normalizedEmails) {
    const invitedUser = await userRepository.findUserByEmail(email);
    participantsToAdd.push({
      userId: invitedUser ? invitedUser._id : null,
      email,
      invitationStatus: 'Pending',
      paymentStatus: 'Unpaid',
      paidAt: null,
    });
  }

let updatedPopulated = await subscriptionRepository.addParticipants(
  subscriptionId,
  participantsToAdd
);

if (!updatedPopulated) {
  const latestSubscription =
    await subscriptionRepository.findSubscriptionById(subscriptionId);

  // An invitation write may have lost a race with cancellation or deletion.
  ensureSubscriptionAcceptsInvitations(latestSubscription);

  const latestParticipants = latestSubscription.participants || [];

  const invitedParticipants = participantsToAdd.filter(
    (p) => extractIdString(p.userId) !== String(ownerUserId)
  );

  const hasDuplicate = invitedParticipants.some((invited) =>
    latestParticipants.some((existing) =>
      existing.email.trim().toLowerCase() === invited.email ||
      (
        invited.userId != null &&
        extractIdString(existing.userId) === extractIdString(invited.userId)
      )
    )
  );

  if (!hasDuplicate && latestParticipants.length > 0) {
    updatedPopulated = await subscriptionRepository.addParticipants(
      subscriptionId,
      invitedParticipants
    );
    if (!updatedPopulated) {
      const afterRetry = await subscriptionRepository.findSubscriptionById(subscriptionId);
      ensureSubscriptionAcceptsInvitations(afterRetry);
    }
  }

  if (!updatedPopulated) {
    throw new AppError(
      409,
      'PARTICIPANT_ALREADY_EXISTS',
      'One of the participants is already in the subscription'
    );
  }
}
  const invitedEmailSet = new Set(normalizedEmails);
  const newlyInvitedParticipants = (
    updatedPopulated.participants || []
  ).filter((participant) =>
    invitedEmailSet.has(participant.email.trim().toLowerCase())
  );

  const inviteContent = buildSharedInviteContent(updatedPopulated, now);

  await notifyParticipantsSafely({
    subscriptionId: extractIdString(updatedPopulated._id),
    participants: newlyInvitedParticipants,
    excludedUserIds: [ownerUserId],
    invitationStatuses: ['Pending'],
    type: 'SharedInvite',
    title: 'Shared subscription invitation',
    message: inviteContent.message,
    subscriptionName: inviteContent.subscriptionName,
    formattedTotal: inviteContent.formattedTotal,
    eventTimestamp: now.getTime(),
  });
  const { getActiveBillingTerms } = require('../subscriptions/subscription.service');
  const activeTerms = getActiveBillingTerms(updatedPopulated, now);
  const totalActivePrice = roundAmount(activeTerms.price);
  const splitParticipants = buildNormalizedParticipantsWithSplit(
    updatedPopulated,
    totalActivePrice
  );

  const acceptedParticipantsCount = splitParticipants.filter(
    (p) => p.userId !== null && p.invitationStatus === 'Accepted'
  ).length;

  return {
    subscriptionId: extractIdString(updatedPopulated._id),
    totalActivePrice,
    acceptedParticipantsCount,
    participants: splitParticipants,
  };
};

const isCanceledPaymentWindowClosed = (subscription, now) => {
  if (subscription.status !== 'Canceled') {
    return false;
  }
  const nextBilling = new Date(subscription.nextBillingDate);
  if (Number.isNaN(nextBilling.getTime())) {
    return true;
  }
  return now.getTime() > nextBilling.getTime();
};

const throwInvitationWriteConflict = async (subscriptionId, userId) => {
  const latest = await subscriptionRepository.findSubscriptionById(subscriptionId);
  if (latest?.status === 'Canceled') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Cannot respond to an invitation for a canceled subscription'
    );
  }
  const participant = latest?.participants?.find(
    (p) => extractIdString(p.userId) === String(userId)
  );
  if (participant && participant.invitationStatus !== 'Pending') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'This invitation has already been accepted'
    );
  }
  throw new AppError(
    404,
    'RESOURCE_NOT_FOUND',
    'Subscription or participant not found'
  );
};

const notifyOwnerOfInvitationResponse = async (
  subscription,
  participant,
  action
) => {
  const participantName = participant.userId?.name || participant.email;
  const accepted = action === 'accept';

  await notifyParticipantsSafely({
    subscriptionId: extractIdString(subscription._id),
    participants: [{
      userId: extractIdString(subscription.ownerUserId),
      invitationStatus: 'Accepted',
    }],
    invitationStatuses: ['Accepted'],
    type: 'SharedUpdate',
    title: accepted ? 'Invitation accepted' : 'Invitation declined',
    message: `${participantName} has ${accepted ? 'accepted' : 'declined'} your invitation to ${subscription.name}.`,
  });
};

const removeParticipant = async (
  subscriptionId,
  callerUserId,
  identifier,
  now = new Date(),
  expectedFields = {}
) => {
  ensureValidObjectId(subscriptionId);

  const subscription = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!subscription) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }
  if (subscription.status === 'Canceled') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Cannot remove participants from a canceled subscription'
    );
  }

  let decodedIdentifier = String(identifier || '').trim();
  try {
    decodedIdentifier = decodeURIComponent(decodedIdentifier).trim();
  } catch (_err) {
    // Keep already-decoded identifier
  }

  if (!decodedIdentifier) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Participant identifier is required');
  }

  const participants = Array.isArray(subscription.participants)
    ? subscription.participants
    : [];

  const isObjectId = mongoose.Types.ObjectId.isValid(decodedIdentifier);
  const targetParticipant = participants.find((p) => {
    if (isObjectId) {
      return extractIdString(p.userId) === decodedIdentifier;
    }
    return p.email.trim().toLowerCase() === decodedIdentifier.toLowerCase();
  });

  if (!targetParticipant) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Participant not found in this subscription'
    );
  }

  const ownerIdStr = extractIdString(subscription.ownerUserId);
  const callerIdStr = String(callerUserId);
  const targetUserIdStr = extractIdString(targetParticipant.userId);

  const isCallerOwner = ownerIdStr === callerIdStr;
  const isCallerSelf =
    targetUserIdStr !== null && targetUserIdStr === callerIdStr;

  if (!isCallerOwner && !isCallerSelf) {
    throw new AppError(
      403,
      'FORBIDDEN',
      'You do not have permission to remove this participant'
    );
  }

  const isTargetOwner =
    targetUserIdStr !== null && targetUserIdStr === ownerIdStr;

  if (isTargetOwner) {
    throw new AppError(
      422,
      'OWNER_CANNOT_LEAVE',
      'The subscription owner cannot leave; cancel or delete the subscription instead'
    );
  }

  const repoIdentifier = targetUserIdStr
    ? { userId: targetUserIdStr }
    : { email: targetParticipant.email };

    const expectedInvitationStatus = expectedFields?.invitationStatus;
    if (expectedInvitationStatus !== undefined) {
      if (targetParticipant.invitationStatus !== expectedInvitationStatus) {
        throw new AppError(
          400,
          'BUSINESS_RULE_VIOLATION',
          'This invitation has already been accepted'
        );
      }
    }

    const removed = await subscriptionRepository.removeParticipant(
      subscriptionId,
      repoIdentifier,
      expectedFields,
      { status: { $ne: 'Canceled' } }
    );

  if (!removed) {
    if (expectedInvitationStatus !== undefined) {
      await throwInvitationWriteConflict(subscriptionId, targetUserIdStr);
    }
    const latest = await subscriptionRepository.findSubscriptionById(
      subscriptionId
    );
    if (latest?.status === 'Canceled') {
      throw new AppError(
        400,
        'BUSINESS_RULE_VIOLATION',
        'Cannot remove participants from a canceled subscription'
      );
    }
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription or participant not found'
    );
  }

  const updatedPopulated = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!updatedPopulated) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription not found'
    );
  }

  if (isCallerOwner && targetUserIdStr !== null) {
    await notifyParticipantsSafely({
      subscriptionId: extractIdString(subscription._id),
      participants: [targetParticipant],
      excludedUserIds: [ownerIdStr],
      invitationStatuses: ['Pending', 'Accepted'],
      type: 'SharedUpdate',
      title: 'Removed from shared subscription',
      message: `You have been removed from the shared subscription ${subscription.name}.`,
    });
  }

  if (
    !isCallerOwner &&
    isCallerSelf &&
    targetParticipant.invitationStatus === 'Accepted'
  ) {
    const participantName =
      targetParticipant.userId?.name || targetParticipant.email;

    await notifyParticipantsSafely({
      subscriptionId: extractIdString(updatedPopulated._id),
      participants: updatedPopulated.participants || [],
      excludedUserIds: [callerIdStr],
      invitationStatuses: ['Accepted'],
      type: 'SharedUpdate',
      title: 'Participant left subscription',
      message: `${participantName} has left the shared subscription ${updatedPopulated.name}. Your share has been recalculated.`,
    });
  }

  return formatSharedSubscriptionResponse(updatedPopulated, callerUserId, now);
};

const respondToInvitation = async (
  subscriptionId,
  userId,
  action,
  now = new Date()
) => {
  ensureValidObjectId(subscriptionId);

  if (!['accept', 'decline'].includes(action)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Action must be accept or decline'
    );
  }

  const subscription = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!subscription) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }
  if (subscription.status === 'Canceled') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Cannot respond to an invitation for a canceled subscription'
    );
  }

  const userIdStr = String(userId);
  const participants = Array.isArray(subscription.participants)
    ? subscription.participants
    : [];

  const participant = participants.find(
    (p) => extractIdString(p.userId) === userIdStr
  );

  if (!participant) {
    throw new AppError(
      403,
      'NOT_PARTICIPANT',
      'You are not an invited participant in this subscription'
    );
  }

  const isOwner = extractIdString(subscription.ownerUserId) === userIdStr;
  if (isOwner && action === 'decline') {
    throw new AppError(
      422,
      'OWNER_CANNOT_LEAVE',
      'The subscription owner cannot decline or leave their own subscription'
    );
  }

  if (participant.invitationStatus !== 'Pending') {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'This invitation has already been accepted'
    );
  }

if (action === 'decline') {
    const result = await removeParticipant(
      subscriptionId,
      userIdStr,
      userIdStr,
      now,
      { invitationStatus: 'Pending' }
    );

    await notifyOwnerOfInvitationResponse(
      subscription,
      participant,
      action
    );

    return result;
  }

  // Compare-and-set: match both the participant and the Pending state atomically.
  const updated = await subscriptionRepository.updateParticipant(
    subscriptionId,
    { userId: userIdStr },
    { invitationStatus: 'Accepted' },
    { invitationStatus: 'Pending' },
    { status: { $ne: 'Canceled' } }
  );

  if (!updated) {
    await throwInvitationWriteConflict(subscriptionId, userIdStr);
  }

  const updatedPopulated = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!updatedPopulated) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription not found'
    );
  }

  await notifyOwnerOfInvitationResponse(
    subscription,
    participant,
    action
  );

  return formatSharedSubscriptionResponse(updatedPopulated, userId, now);
};

const updatePaymentStatus = async (
  subscriptionId,
  userId,
  paymentStatus,
  now = new Date()
) => {
  ensureValidObjectId(subscriptionId);

  if (!['Paid', 'Unpaid'].includes(paymentStatus)) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Payment status must be Paid or Unpaid'
    );
  }

  const subscription = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!subscription) {
    throw new AppError(404, 'RESOURCE_NOT_FOUND', 'Subscription not found');
  }

  const userIdStr = String(userId);

  const isHiddenForUser = (sub) =>
    (sub?.hiddenForUserIds || []).some(
      (id) => extractIdString(id) === userIdStr
    );

  if (isHiddenForUser(subscription)) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription not found'
    );
  }
  const participants = Array.isArray(subscription.participants)
    ? subscription.participants
    : [];

  const participant = participants.find(
    (p) => extractIdString(p.userId) === userIdStr
  );

  if (!participant || participant.invitationStatus !== 'Accepted') {
    throw new AppError(
      403,
      'NOT_PARTICIPANT',
      'Only participants who have accepted the invitation can update their payment status'
    );
  }

  const ownerIdStr = extractIdString(subscription.ownerUserId);

  if (userIdStr === ownerIdStr) {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Subscription owners do not have a payment status'
    );
  }

  if (isCanceledPaymentWindowClosed(subscription, now)) {
    throw new AppError(
      400,
      'BUSINESS_RULE_VIOLATION',
      'Cannot update payment status after the final billing period of a canceled subscription'
    );
  }

  const paidAt = paymentStatus === 'Paid' ? now : null;

  // allow payment updates on canceled subscriptions only until nextBillingDate
  const updated = await subscriptionRepository.updateParticipant(
    subscriptionId,
    { userId: userIdStr },
    { paymentStatus, paidAt },
    {
      paymentStatus: { $ne: paymentStatus },
      invitationStatus: 'Accepted',
    },
    {
      hiddenForUserIds: { $ne: userId },
      $or: [
        { status: { $ne: 'Canceled' } },
        { nextBillingDate: { $gte: now } },
      ],
    }
  );

  if (!updated) {
    const current = await subscriptionRepository.findSubscriptionById(
      subscriptionId
    );

    if (isHiddenForUser(current)) {
      throw new AppError(
        404,
        'RESOURCE_NOT_FOUND',
        'Subscription not found'
      );
    }

    if (current && isCanceledPaymentWindowClosed(current, now)) {
      throw new AppError(
        400,
        'BUSINESS_RULE_VIOLATION',
        'Cannot update payment status after the final billing period of a canceled subscription'
      );
    }

    const currentParticipant = current?.participants?.find(
      (p) => extractIdString(p.userId) === userIdStr
    );

    if (
      currentParticipant?.invitationStatus === 'Accepted' &&
      currentParticipant.paymentStatus === paymentStatus
    ) {
      return {
        subscriptionId: extractIdString(current._id),
        participant: {
          userId: extractIdString(currentParticipant.userId),
          email: currentParticipant.email,
          paymentStatus: currentParticipant.paymentStatus,
          paidAt: currentParticipant.paidAt || null,
        },
      };
    }

    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription or participant not found'
    );
  }

  const updatedPopulated = await subscriptionRepository.findSubscriptionById(
    subscriptionId
  );
  if (!updatedPopulated) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Subscription not found'
    );
  }
  const updatedParticipant = updatedPopulated.participants.find(
    (p) => extractIdString(p.userId) === userIdStr
  );

  if (!updatedParticipant) {
    throw new AppError(
      404,
      'RESOURCE_NOT_FOUND',
      'Participant not found in this subscription'
    );
  }

  if (
    updatedParticipant.paymentStatus === paymentStatus
  ) {
    const paymentMessage = paymentStatus === 'Paid'
      ? 'marked their share as paid'
      : 'marked their share as unpaid';

    await notifyParticipantsSafely({
      subscriptionId: extractIdString(updatedPopulated._id),
      participants: updatedPopulated.participants || [],
      excludedUserIds: [userIdStr],
      invitationStatuses: ['Accepted'],
      type: 'SharedUpdate',
      title: 'Payment status updated',
      message: `${updatedParticipant.email} ${paymentMessage} for ${updatedPopulated.name}.`,
    });
  }

  return {
    subscriptionId: extractIdString(updatedPopulated._id),
    participant: {
      userId: extractIdString(updatedParticipant.userId),
      email: updatedParticipant.email,
      paymentStatus: updatedParticipant.paymentStatus,
      paidAt: updatedParticipant.paidAt || null,
    },
  };
};

module.exports = {
  calculateCostSplit,
  calculateEstimatedSplit,
  buildSharedInviteContent,
  buildNormalizedParticipantsWithSplit,
  addParticipants,
  respondToInvitation,
  updatePaymentStatus,
  removeParticipant,
};

