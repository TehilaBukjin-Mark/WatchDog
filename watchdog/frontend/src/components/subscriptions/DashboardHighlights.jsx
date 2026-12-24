import React from 'react';
import { ArrowRight, CalendarDays, Clock3 } from 'lucide-react';
import {
    formatCurrency,
    formatDate,
    getNextChargeDate,
    getNextChargeAmount,
    getNextChargeCurrency,
    getNextChargeTotalAmount,
    getNextChargeFrequency,
    getFrequencyLabel
} from '../../utils/subscriptions.utils.js';
import CategoryBreakdown from './CategoryBreakdown.jsx';

function getUpcoming(items, getDate) {
    const today = new Date().toISOString().slice(0, 10);

    return items
        .filter((item) => {
            const date = getDate(item);
            return date &&
                Number.isFinite(new Date(date).getTime()) &&
                new Date(date).toISOString().slice(0, 10) >= today;
        })
        .sort((a, b) =>
            new Date(getDate(a)) - new Date(getDate(b))
        )[0];
}

function shortDate(value) {
    return formatDate(value).replace(/ \d{4}$/, '');
}

export default function DashboardHighlights({
    subscriptions = [],
    onViewDetails,
    onCategorySelect
}) {
    const available = subscriptions.filter(
        (sub) => sub.status !== 'Canceled'
    );

    const nextCharge = getUpcoming(
        available.filter(
            (sub) =>
                getNextChargeAmount(sub) > 0
        ),
        getNextChargeDate
    );

    const nextTrial = getUpcoming(
        available.filter(
            (sub) =>
                sub.status === 'Trial' &&
                sub.offer?.type === 'freeTrial'
        ),
        (sub) => sub.offer?.endDate
    );

    const currency = nextCharge ? getNextChargeCurrency(nextCharge) : undefined;

    return (
        <section className="dashboard-highlights">
            <article className="highlight-card highlight-charge">
                <div className="highlight-label">
                    <CalendarDays size={16} />
                    Next charge
                </div>

                {nextCharge ? (
                    <>
                        <button
                            type="button"
                            className="highlight-title"
                            onClick={() => onViewDetails(nextCharge)}
                        >
                            {shortDate(getNextChargeDate(nextCharge))}
                            {' · '}
                            {nextCharge.name}
                        </button>

                        <p className="highlight-description">
                            {nextCharge.isShared
                                ? `Shared with ${Math.max(
                                    0,
                                    (nextCharge.acceptedParticipantsCount || 1) - 1
                                )} other(s)`
                                : getFrequencyLabel(
                                    getNextChargeFrequency(nextCharge)
                                )}
                        </p>

                        <div className="highlight-amount">
                            {formatCurrency(
                                getNextChargeAmount(nextCharge),
                                currency
                            )}
                        </div>

                        {nextCharge.isShared && (
                            <p className="highlight-description">
                                Your share of{' '}
                                {formatCurrency(
                                    getNextChargeTotalAmount(nextCharge),
                                    currency
                                )}
                            </p>
                        )}
                    </>
                ) : (
                    <h3>No upcoming charges</h3>
                )}
            </article>

            <CategoryBreakdown
                subscriptions={subscriptions}
                onCategorySelect={onCategorySelect}
            />
        </section>
    );
}