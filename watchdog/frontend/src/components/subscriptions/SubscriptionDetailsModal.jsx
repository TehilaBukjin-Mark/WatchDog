import React, { useState } from 'react';
import Button from '../common/Button.jsx';
import ConfirmationModal from '../common/ConfirmationModal.jsx';
import { Input } from '../common/FormControls.jsx';
import Error from '../common/Error.jsx';
import * as subscriptionsApi from '../../api/subscriptions.api.js';
import { isValidEmail } from '../../utils/auth.utils.js';
import Modal from '../common/Modal.jsx';
import BrandLogo from './BrandLogo.jsx';
import SubscriptionParticipantRow from './SubscriptionParticipantRow.jsx';
import {
    formatCurrency,
    formatDisplayDate,
    getNextChargeDate
} from '../../utils/subscriptions.utils.js';

export default function SubscriptionDetailsModal({
    isOpen,
    onClose,
    subscription,
    currentUserId,
    onSharedAction,
    isActionPending = false,
    actionError = '',
    onClearActionError
}) {
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteError, setInviteError] = useState('');
    const [participantToRemove, setParticipantToRemove] = useState(null);

    const handleInvite = async (event) => {
        event.preventDefault();

        const email = inviteEmail.trim().toLowerCase();

        if (!isValidEmail(email)) {
            setInviteError('Please enter a valid email address.');
            return;
        }

        setInviteError('');

        const success = await onSharedAction(
            () => subscriptionsApi.addParticipants(subscription._id, [email]),
            {
                onError: (message, code) => {
                    setInviteError(message);

                    if (code === 'PARTICIPANT_ALREADY_EXISTS') {
                        setInviteEmail('');
                    }
                }
            }
        );

        if (success) {
            setInviteEmail('');
        }
    };

    const handleRemove = async () => {
        if (!participantToRemove) {
            return;
        }

        const identifier =
            participantToRemove.userId || participantToRemove.email;

        const success = await onSharedAction(() =>
            subscriptionsApi.removeParticipant(subscription._id, identifier)
        );

        if (success) {
            setParticipantToRemove(null);
        }
    };

    if (!isOpen || !subscription) {
        return null;
    }

    const {
        name,
        category,
        status,
        currency,
        nextBillingDate,
        nextInstallmentDate,
        isShared,
        isOwner,
        totalActivePrice,
        personalShare,
        acceptedParticipantsCount,
        participants = []
    } = subscription;

    const currentParticipant = participants.find(
        (participant) =>
            participant.userId != null &&
            String(participant.userId) === String(currentUserId)
    );

    const hasPendingInvitation =
        !isOwner &&
        currentParticipant?.invitationStatus === 'Pending';

    const handleInvitationResponse = (action) =>
        onSharedAction(
            () => subscriptionsApi.respondToInvitation(subscription._id, action),
            { closeAfterSuccess: action === 'decline' }
        );

    const isAcceptedParticipant =
        currentParticipant?.invitationStatus === 'Accepted';

    const handlePaymentToggle = () => {
        if (isOwner || !isShared || !isAcceptedParticipant) {
            return;
        }

        const nextStatus =
            currentParticipant.paymentStatus === 'Paid'
                ? 'Unpaid'
                : 'Paid';

        return onSharedAction(() =>
            subscriptionsApi.updatePaymentStatus(
                subscription._id,
                nextStatus
            )
        );
    };

    if (participantToRemove) {
        return (
            <ConfirmationModal
                isOpen
                title="Remove participant"
                onClose={() => {
                    onClearActionError?.();
                    setParticipantToRemove(null);
                }}
                onConfirm={handleRemove}
                confirmLabel="Remove Participant"
                pendingLabel="Removing..."
                isPending={isActionPending}
            >
                <p>
                    Remove {participantToRemove.name || participantToRemove.email}?
                </p>
                <p>Participant shares will be recalculated.</p>
                {actionError && <Error message={actionError} />}
            </ConfirmationModal>
        );
    }

    const activeFrequency =
        status === 'Introductory' || status === 'Trial'
            ? subscription.offer?.frequency || subscription.frequency
            : subscription.frequency;

    const frequencyUnits = {
        daily: 'day',
        weekly: 'week',
        monthly: 'month',
        yearly: 'year'
    };

    const frequencyUnit = frequencyUnits[activeFrequency];

    const activeCurrency =
        status === 'Introductory' || status === 'Trial'
            ? subscription.offer?.currency || currency
            : currency;

    return (
        
        <Modal
           size="md"
           showPaw
           isOpen={isOpen}
           onClose={onClose}
           title={name}
           header={subscription.icon ? (
              <div className="modal-title">
                  <BrandLogo
                      icon={subscription.icon}
                      category={category}
                      size={28}
                  />
                   <h2>{name}</h2>
               </div>
            ) : null}
        >
            <div className="sub-details">
                {actionError && <Error message={actionError} />}
                <div className="sub-card-badges">
                    <span className="sub-badge sub-badge--category">
                        {category}
                    </span>

                    <span className={`sub-badge sub-badge--status sub-badge--${status.toLowerCase()}`}>
                        {status}
                    </span>

                    <span className="sub-badge sub-badge--shared">
                        {isShared
                            ? `Shared (${isOwner ? 'Owner' : 'Member'})`
                            : 'Personal'}
                    </span>
                </div>

                {hasPendingInvitation && (
                    <section className="sub-details-participants">
                        <h3>Subscription invitation</h3>
                        <p>You have been invited to join this subscription.</p>

                        <div className="sub-form-actions">
                            <Button
                                variant="secondary"
                                disabled={isActionPending}
                                onClick={() => handleInvitationResponse('decline')}
                            >
                                Decline Invitation
                            </Button>

                            <Button
                                disabled={isActionPending}
                                onClick={() => handleInvitationResponse('accept')}
                            >
                                Accept Invitation
                            </Button>
                        </div>
                    </section>
                )}

                <div className={`sub-details-summary${isShared ? '' : ' sub-details-summary--personal'}`}>
                    {isShared ? (
                        <>
                            <div className="sub-details-price">
                                <span>Total plan</span>
                                <strong>
                                    {formatCurrency(totalActivePrice, activeCurrency)}
                                </strong>
                            </div>

                            <div className="sub-details-price">
                                <span>Your share</span>
                                <strong>
                                    {formatCurrency(personalShare, activeCurrency)}
                                </strong>
                            </div>
                        </>
                    ) : (
                        <div className="sub-details-price">
                            <span>Subscription price</span>
                            <div className="sub-details-price-value">
                                <strong>
                                    {formatCurrency(totalActivePrice, activeCurrency)}
                                </strong>
                                {frequencyUnit && !nextInstallmentDate && (
                                    <span>/ {frequencyUnit}</span>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="sub-details-meta">
                    <span>
                        {nextInstallmentDate ? 'Next installment' : 'Next billing date'}
                    </span>
                    <strong>
                        {formatDisplayDate(status === 'Canceled' ? nextBillingDate : getNextChargeDate(subscription))}
                    </strong>
                </div>

                {status !== 'Canceled' && nextInstallmentDate && (
                    <div className="sub-details-meta">
                        <span>Annual renewal</span>
                        <strong>{formatDisplayDate(nextBillingDate)}</strong>
                    </div>
                )}

                {(isShared || participants.length > 0) && (<section className="sub-details-participants">
                    <div className="sub-details-section-header">
                        <h3>Participants ({participants.length})</h3>

                        {isShared && (
                            <span>
                                {acceptedParticipantsCount} accepted
                            </span>
                        )}
                    </div>

                    {participants.length === 0 ? (
                        <p className="sub-details-empty">
                            This subscription is not shared yet.
                        </p>
                    ) : (
                        <ul className="sub-participant-list">
                            {participants.map((participant) => (
                                <SubscriptionParticipantRow
                                    key={participant.email}
                                    participant={participant}
                                    currency={activeCurrency}
                                    isCurrentUser={participant === currentParticipant}
                                    canRemove={isOwner && !participant.isOwner}
                                    isActionPending={isActionPending}
                                    onRemove={setParticipantToRemove}
                                />
                            ))}
                        </ul>
                    )}
                </section>)}

                {!isOwner && isShared && isAcceptedParticipant && (
                    <section className="sub-details-participants">
                        <h3>Your payment</h3>
                        <p>
                            Payment status: {currentParticipant.paymentStatus}
                        </p>

                        <Button
                            disabled={isActionPending}
                            onClick={handlePaymentToggle}
                        >
                            {currentParticipant.paymentStatus === 'Paid'
                                ? 'Mark as Unpaid'
                                : 'Mark as Paid'}
                        </Button>
                    </section>
                )}


                {isOwner && status !== 'Canceled' && (
                    <section className="sub-details-participants">
                        <h3>Invite participants</h3>
                        {!isShared && (
                            <p className="sub-details-invite-note">
                                Share this subscription with others.
                            </p>
                        )}

                        <form onSubmit={handleInvite} noValidate>
                            <Input
                                id="participant-email"
                                label="Email address"
                                type="email"
                                value={inviteEmail}
                                placeholder="name@example.com"
                                disabled={isActionPending}
                                required
                                onChange={(event) => {
                                    setInviteEmail(event.target.value);
                                    setInviteError('');
                                }}
                            />

                            {inviteError && <Error message={inviteError} />}

                            <div className="sub-form-actions">
                                <Button
                                    type="submit"
                                    disabled={isActionPending}
                                >
                                    {isActionPending ? 'Sending...' : 'Send Invitation'}
                                </Button>
                            </div>
                        </form>
                    </section>
                )}
            </div>
        </Modal>
    );
}
