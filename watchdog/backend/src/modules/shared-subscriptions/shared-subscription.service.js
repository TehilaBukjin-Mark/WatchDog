
/**
 * Calculates the cost split between registered
 * participants with Accepted invitation status.
 * The owner receives the rounding remainder.
 */
function calculateCostSplit(totalActivePrice, participants) {
    const totalCents = Math.round(totalActivePrice * 100);

    const acceptedParticipants = participants.filter(
        (participant) =>
            participant.userId != null &&
            participant.invitationStatus === 'Accepted'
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
            participant.userId != null &&
            participant.invitationStatus === 'Accepted';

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
}

module.exports = {
    calculateCostSplit
};
