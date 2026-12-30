import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';
import { useTranslation } from 'react-i18next';
import React from 'react';
import Button from '../common/Button.jsx';

export default function SubscriptionParticipantRow({
    participant,
    currency,
    isCurrentUser = false,
    canRemove = false,
    isActionPending = false,
    onRemove
}) {
    const { t } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();
    const displayName = participant.name || participant.email;

    const initials = displayName
        .split(/[\s@.]+/)
        .slice(0, 2)
        .map((part) => part.charAt(0))
        .join('')
        .toUpperCase();

    return (
        <li className="sub-participant-row">
            <div
                className="sub-participant-avatar"
                aria-hidden="true"
            >
                {initials}
            </div>

            <div className="sub-participant-info">
                <strong>{displayName}</strong>

                <span>
                    {participant.isOwner ? t("details.owner") : t("details.member")}
                    {isCurrentUser ? ` - ${t("details.you")}` : ""}
                </span>

                <span>{participant.email}</span>
            </div>

            <div className="sub-participant-status">
                <strong>
                    {participant.invitationStatus === 'Pending' &&
                    participant.estimatedShareAmount != null
                        ? `~${formatDisplayCurrency(participant.estimatedShareAmount, currency)}`
                        : formatDisplayCurrency(participant.shareAmount, currency)}
                </strong>

                <span className={`sub-participant-state sub-participant-state--${participant.invitationStatus.toLowerCase()}`}>
                    {t(`details.${participant.invitationStatus}`, { defaultValue: participant.invitationStatus })}
                </span>

                {!participant.isOwner && participant.invitationStatus === 'Accepted' && (
                    <span className={`sub-participant-state sub-participant-state--${participant.paymentStatus.toLowerCase()}`}>
                        {t(`details.${participant.paymentStatus}`, { defaultValue: participant.paymentStatus })}
                    </span>
                )}
            </div>

            {canRemove && (
                <Button
                    variant="secondary"
                    disabled={isActionPending}
                    onClick={() => onRemove(participant)}
                >
                    {t("details.remove")}
                </Button>
            )}
        </li>
    );
}
