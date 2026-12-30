import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';
import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import Button from '../common/Button.jsx';
import ConfirmationModal from '../common/ConfirmationModal.jsx';
import { Field, FormDialogTitle } from '../common/FormDialog.jsx';
import { PawPrint } from 'lucide-react';
import Error from '../common/Error.jsx';
import * as subscriptionsApi from '../../api/subscriptions.api.js';
import { isValidEmail } from '../../utils/auth.utils.js';
import Modal from '../common/Modal.jsx';
import BrandLogo from './BrandLogo.jsx';
import SubscriptionParticipantRow from './SubscriptionParticipantRow.jsx';
import {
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
    const { t } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteError, setInviteError] = useState('');
    const [participantToRemove, setParticipantToRemove] = useState(null);

    const handleInvite = async (event) => {
        event.preventDefault();

        const email = inviteEmail.trim().toLowerCase();

        if (!isValidEmail(email)) {
            setInviteError({ key: "details.invalidEmail" });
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
        projectedShare,
        estimatedParticipantsCount,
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
                title={t("details.removeParticipant")}
                onClose={() => {
                    onClearActionError?.();
                    setParticipantToRemove(null);
                }}
                onConfirm={handleRemove}
                confirmLabel={t("details.removeParticipant")}
                pendingLabel={t("details.removing")}
                isPending={isActionPending}
            >
                <p>
                    {t("details.removeQuestion", { name: participantToRemove.name || participantToRemove.email })}
                </p>
                <p>{t("details.recalculateShares")}</p>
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
            className="form-dialog form-dialog--medium subscription-details-dialog"
            isOpen={isOpen}
            onClose={onClose}
            closeDisabled={isActionPending}
            title={name}
            header={(
                <div className="modal-title">
                    {subscription.icon ? (
                        <BrandLogo icon={subscription.icon} category={category} size={28} />
                    ) : (
                        <span className="modal-paw" aria-hidden="true"><PawPrint size={16} /></span>
                    )}
                    <FormDialogTitle subject={name} />
                </div>
            )}
        >
            <div className="sub-details">
                {actionError && <Error message={actionError} />}
                <div className="sub-card-badges">
                    <span className="sub-badge sub-badge--category">
                        {t(`categories.${category}`, { defaultValue: category })}
                    </span>

                    <span className={`sub-badge sub-badge--status sub-badge--${status.toLowerCase()}`}>
                        {t(`statuses.${status}`, { defaultValue: status })}
                    </span>

                    <span className="sub-badge sub-badge--shared">
                        {isShared
                            ? t(isOwner ? "details.sharedOwner" : "details.sharedMember")
                            : t("details.personal")}
                    </span>
                </div>

                {hasPendingInvitation && (
                    <section className="sub-details-participants">
                        <h3>{t("details.invitation")}</h3>
                        <p>{t("details.invitationDescription")}</p>

                        <div className="form-dialog-actions">
                            <Button
                                variant="secondary"
                                disabled={isActionPending}
                                onClick={() => handleInvitationResponse('decline')}
                            >
                                {t("details.declineInvitation")}
                            </Button>

                            <Button
                                className="form-dialog-submit form-dialog-submit--plain"
                                disabled={isActionPending}
                                onClick={() => handleInvitationResponse('accept')}
                            >
                                {t("details.acceptInvitation")}
                            </Button>
                        </div>
                    </section>
                )}

                <div className={`sub-details-summary${isShared ? '' : ' sub-details-summary--personal'}`}>
                    {isShared ? (
                        <>
                            <div className="sub-details-price">
                                <span>{t("details.totalPlan")}</span>
                                <strong>
                                    {formatDisplayCurrency(totalActivePrice, activeCurrency)}
                                </strong>
                            </div>

                            <div className="sub-details-price">
                                <span>
                                    {hasPendingInvitation
                                        ? t("subscriptions.estimatedShareLabel")
                                        : t("subscriptions.yourShare")}
                                </span>
                                <strong>
                                    {formatDisplayCurrency(
                                        hasPendingInvitation && projectedShare != null
                                            ? projectedShare
                                            : personalShare,
                                        activeCurrency
                                    )}
                                </strong>
                                {hasPendingInvitation && projectedShare != null && (
                                    <small className="sub-details-share-note">
                                        {t("subscriptions.estimatedShareNote", {
                                            count: estimatedParticipantsCount
                                        })}
                                    </small>
                                )}
                            </div>
                        </>
                    ) : (
                        <div className="sub-details-price">
                            <span>{t("details.subscriptionPrice")}</span>
                            <div className="sub-details-price-value">
                                <strong>
                                    {formatDisplayCurrency(totalActivePrice, activeCurrency)}
                                </strong>
                                {frequencyUnit && !nextInstallmentDate && (
                                    <span>/ {t(`details.${frequencyUnit}`)}</span>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                <div className="sub-details-meta">
                    <span>
                        {nextInstallmentDate ? t("details.nextInstallment") : t("details.nextBillingDate")}
                    </span>
                    <strong>
                        {formatDisplayDate(status === 'Canceled' ? nextBillingDate : getNextChargeDate(subscription))}
                    </strong>
                </div>

                {status !== 'Canceled' && nextInstallmentDate && (
                    <div className="sub-details-meta">
                        <span>{t("details.annualRenewal")}</span>
                        <strong>{formatDisplayDate(nextBillingDate)}</strong>
                    </div>
                )}

                {(isShared || participants.length > 0) && (<section className="sub-details-participants">
                    <div className="sub-details-section-header">
                        <h3>{t("details.participants", { count: participants.length })}</h3>

                        {isShared && (
                            <span>
                                {t("details.acceptedCount", { count: acceptedParticipantsCount })}
                            </span>
                        )}
                    </div>

                    {participants.length === 0 ? (
                        <p className="sub-details-empty">
                            {t("details.notSharedYet")}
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
                        <h3>{t("details.yourPayment")}</h3>
                        <p>
                            {t("details.paymentStatus")} {t(`details.${currentParticipant.paymentStatus}`)}
                        </p>

                        <div className="form-dialog-actions">
                            <Button
                                className="form-dialog-submit form-dialog-submit--plain"
                                disabled={isActionPending}
                                onClick={handlePaymentToggle}
                            >
                                {currentParticipant.paymentStatus === 'Paid'
                                    ? t("details.markUnpaid")
                                    : t("details.markPaid")}
                            </Button>
                        </div>
                    </section>
                )}


                {isOwner && status !== 'Canceled' && (
                    <section className="sub-details-participants">
                        <h3>{t("details.inviteParticipants")}</h3>
                        {!isShared && (
                            <p className="sub-details-invite-note">
                                {t("details.shareDescription")}
                            </p>
                        )}

                        <form className="form-dialog-form form-dialog-form--single" onSubmit={handleInvite} noValidate>
                            <Field id="participant-email" label={t("details.emailAddress")}>
                                <input
                                    id="participant-email"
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
                            </Field>

                            {inviteError && <Error message={typeof inviteError === "object" ? t(inviteError.key) : inviteError} />}

                            <div className="form-dialog-actions">
                                <Button
                                    type="submit"
                                    className="form-dialog-submit form-dialog-submit--plain"
                                    disabled={isActionPending}
                                >
                                    {isActionPending ? t("details.sending") : t("details.sendInvitation")}
                                </Button>
                            </div>
                        </form>
                    </section>
                )}
            </div>
        </Modal>
    );
}
