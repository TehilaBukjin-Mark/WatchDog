import React from 'react';
import { ArrowRight, CalendarDays, Clock3 } from 'lucide-react';
import {
    formatCurrency,
    formatDate,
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
                sub.status !== 'Trial' &&
                Number(sub.isShared
                    ? sub.personalShare
                    : sub.totalActivePrice) > 0
        ),
        (sub) => sub.nextBillingDate
    );

    const nextTrial = getUpcoming(
        available.filter(
            (sub) =>
                sub.status === 'Trial' &&
                sub.offer?.type === 'freeTrial'
        ),
        (sub) => sub.offer?.endDate
    );

    const currency =
        nextCharge?.offer?.currency || nextCharge?.currency;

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
                            {shortDate(nextCharge.nextBillingDate)}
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
                                    nextCharge.offer?.frequency ||
                                    nextCharge.frequency
                                )}
                        </p>

                        <div className="highlight-amount">
                            {formatCurrency(
                                nextCharge.isShared
                                    ? nextCharge.personalShare
                                    : nextCharge.totalActivePrice,
                                currency
                            )}
                        </div>

                        {nextCharge.isShared && (
                            <p className="highlight-description">
                                Your share of{' '}
                                {formatCurrency(
                                    nextCharge.totalActivePrice,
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