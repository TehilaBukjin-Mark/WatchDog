import React from 'react';
import { Calendar, Users, Sparkles, Edit2, Ban, Trash2 } from 'lucide-react';
import Button from '../common/Button.jsx';
import BrandLogo from './BrandLogo.jsx';
import {
    formatCurrency,
    formatDisplayDate,
    getNextChargeDate,
    getFrequencyLabel
} from '../../utils/subscriptions.utils.js';

export default function SubscriptionCard({
    subscription,
    onViewDetails,
    onEdit,
    onRequestCancel,
    onRequestDelete,
    isMutating = false
}) {
    const {
        name,
        category,
        icon,
        price,
        currency,
        frequency,
        installmentsCount = 1,
        nextBillingDate,
        nextInstallmentDate,
        status,
        offer,
        isShared,
        isOwner,
        acceptedParticipantsCount,
        totalActivePrice,
        personalShare,
        personalShareILS,
        currentMonthExpectedILS,
        canceledAt
    } = subscription;

    const isCanceled = status === 'Canceled';
    const activeCurrency = offer?.currency || currency;
    const isYearlyInstallments = frequency === 'yearly' && installmentsCount > 1;

    return (
        <article
            className={`sub-card ${isCanceled ? 'sub-card--canceled' : ''}`}
            data-testid={`subscription-card-${subscription._id}`}
        >
            <div className="sub-card-top">
                <div className="sub-card-title-group">
                    <div className="sub-card-badges">
                        <span className="sub-badge sub-badge--category">{category}</span>
                        <span className={`sub-badge sub-badge--status sub-badge--${status.toLowerCase()}`}>
                            {status}
                        </span>
                        {isShared && (
                            <span className="sub-badge sub-badge--shared">
                                <Users size={12} />
                                {isOwner ? 'Shared (Owner)' : 'Shared (Member)'}
                            </span>
                        )}
                    </div>
                    <div className="sub-card-brand">
                         <BrandLogo
                             icon={icon}
                             category={category}
                             size={28}
                         />
                         <h3 className="sub-card-name">{name}</h3>
                    </div>
                </div>

                <div className="sub-card-pricing">
                    <div className="sub-price-primary">
                        <span className="sub-price-label">Expected this month</span>
                        <strong>{formatCurrency(currentMonthExpectedILS, 'ILS')}</strong>
                    </div>

                    <div className="sub-price-secondary">
                        {formatCurrency(price, currency)} / {getFrequencyLabel(frequency)}
                        {isYearlyInstallments && ` | ${installmentsCount} monthly installments`}
                    </div>

                    {isShared && (
                        <div className="sub-price-secondary">
                            Your Share: {formatCurrency(personalShare, activeCurrency)}
                            {activeCurrency === 'USD' && (
                                <span> ({formatCurrency(personalShareILS, 'ILS')})</span>
                            )}
                            <div>
                                Total Plan: {formatCurrency(totalActivePrice, activeCurrency)}
                                {acceptedParticipantsCount > 0 &&
                                    ` | ${acceptedParticipantsCount} active member${acceptedParticipantsCount > 1 ? 's' : ''}`}
                            </div>
                        </div>
                    )}
                </div>
            </div>

            {offer && !isCanceled && (
                <div className="sub-offer-strip">
                    <Sparkles size={14} />
                    <span>
                        {offer.type === 'freeTrial'
                            ? `Free Trial active until ${formatDisplayDate(offer.endDate)} — then ${formatCurrency(price, currency)} / ${frequency}`
                            : `Introductory price (${formatCurrency(offer.price, offer.currency || currency)}) until ${formatDisplayDate(offer.endDate)} — then ${formatCurrency(price, currency)}`}
                    </span>
                </div>
            )}

            <div className="sub-card-meta">
                <div className="sub-meta-item">
                    <Calendar size={14} />
                    {isCanceled ? (
                        <span>Canceled on {formatDisplayDate(canceledAt)} (retained 30 days)</span>
                    ) : (
                        <span>
                            {nextInstallmentDate ? 'Next installment' : 'Next billing'}:
                            {' '}
                            <strong>
                                {formatDisplayDate(getNextChargeDate(subscription))}
                            </strong>
                        </span>
                    )}
                </div>
                {!isCanceled && nextInstallmentDate && (
                    <div className="sub-meta-item">
                        <Calendar size={14} />
                        <span>
                            Annual renewal: <strong>{formatDisplayDate(nextBillingDate)}</strong>
                        </span>
                    </div>
                )}
            </div>

            <div className="sub-card-actions">
                <Button
                    variant="secondary"
                    onClick={() => onViewDetails(subscription)}
                    disabled={isMutating}
                >
                    <span className="btn-icon-label">
                        <Users size={14} />
                        View Details
                    </span>
                </Button>

                {isOwner && (
                    <>
                        {!isCanceled && (
                            <>
                                <Button
                                    variant="secondary"
                                    onClick={() => onEdit(subscription)}
                                    disabled={isMutating}
                                >
                                    <span className="btn-icon-label">
                                        <Edit2 size={14} />
                                        Edit
                                    </span>
                                </Button>

                                <Button
                                    variant="secondary"
                                    onClick={() => onRequestCancel(subscription)}
                                    disabled={isMutating}
                                >
                                    <span className="btn-icon-label">
                                        <Ban size={14} />
                                        Cancel Subscription
                                    </span>
                                </Button>
                            </>
                        )}

                        <Button
                            variant="danger"
                            onClick={() => onRequestDelete(subscription)}
                            disabled={isMutating}
                        >
                            <span className="btn-icon-label">
                                <Trash2 size={14} />
                                Delete
                            </span>
                        </Button>
                    </>
                )}
            </div>
        </article>
    );
}
