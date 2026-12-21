import React from 'react';
import Button from '../common/Button.jsx';
import { formatCurrency } from '../../utils/subscriptions.utils.js';

export default function SubscriptionParticipantRow({
    participant,
    currency,
    isCurrentUser = false,
    canRemove = false,
    isActionPending = false,
    onRemove
}) {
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
                    {participant.isOwner ? 'Owner' : 'Member'}
                    {isCurrentUser ? ' - You' : ''}
                </span>

                <span>{participant.email}</span>
            </div>

            <div className="sub-participant-status">
                <strong>
                    {formatCurrency(participant.shareAmount, currency)}
                </strong>

                <span className={`sub-participant-state sub-participant-state--${participant.invitationStatus.toLowerCase()}`}>
                    {participant.invitationStatus}
                </span>

                {!participant.isOwner && participant.invitationStatus === 'Accepted' && (
                    <span className={`sub-participant-state sub-participant-state--${participant.paymentStatus.toLowerCase()}`}>
                        {participant.paymentStatus}
                    </span>
                )}
            </div>

            {canRemove && (
                <Button
                    variant="secondary"
                    disabled={isActionPending}
                    onClick={() => onRemove(participant)}
                >
                    Remove
                </Button>
            )}
        </li>
    );
}
