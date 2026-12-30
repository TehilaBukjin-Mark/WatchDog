const notificationService = require('../modules/notifications/notification.service');
const emailService = require('./email.service');
const env = require('../config/env');

const extractIdString = (value) => {
  if (!value) return null;
  return String(value._id || value);
};

const sendRegistrationInviteSafely = async (
  email,
  { subscriptionName, formattedTotal } = {}
) => {
  try {
    const registrationUrl = `${env.clientUrl.replace(/\/+$/, '')}/register`;
    const inviteText = subscriptionName && formattedTotal
      ? `You have been invited to join the shared subscription ${subscriptionName} (total ${formattedTotal}, split equally among participants).`
      : 'You have been invited to join a shared subscription.';

    await emailService.sendEmail({
      to: email,
      subject: 'WatchDog - Shared subscription invitation',
      text: `${inviteText} Register with WatchDog using this email address to access your invitation: ${registrationUrl}`,
    });
  } catch (error) {
    console.error('Failed to send registration invitation', error);
  }
};

const notifyParticipantsSafely = async ({
  subscriptionId,
  participants,
  type,
  title,
  message,
  excludedUserIds = [],
  invitationStatuses = ['Pending', 'Accepted'],
  eventTimestamp = Date.now(),
  subscriptionName,
  formattedTotal,
}) => {
  const excludedIds = new Set(
    excludedUserIds.map(extractIdString)
  );

  const notifiedIds = new Set();
  const notifiedEmails = new Set();

  for (const participant of participants) {
    const userId = extractIdString(participant.userId);
    const email = participant.email?.trim().toLowerCase();

    if (!invitationStatuses.includes(participant.invitationStatus)) {
      continue;
    }

    if (
      !userId &&
      type === 'SharedInvite' &&
      participant.invitationStatus === 'Pending' &&
      email &&
      !notifiedEmails.has(email)
    ) {
      notifiedEmails.add(email);
      await sendRegistrationInviteSafely(email, {
        subscriptionName,
        formattedTotal,
      });
      continue;
    }

    if (
      !userId ||
      excludedIds.has(userId) ||
      notifiedIds.has(userId)
    ) {
      continue;
    }

    notifiedIds.add(userId);

    const notification = {
      userId,
      type,
      title,
      message,
      relatedEntityId: subscriptionId,
      relatedEntityType: 'Subscription',
    };

    if (type === 'SharedInvite') {
      notification.dedupKey =
        `invite:${subscriptionId}:${email}:${eventTimestamp}`;
    }

    try {
      await notificationService.dispatchNotification(notification);
    } catch (error) {
      console.error(
        'Failed to dispatch shared subscription notification',
        { subscriptionId, userId, type },
        error
      );
    }
  }
};

module.exports = {
  notifyParticipantsSafely,
};
