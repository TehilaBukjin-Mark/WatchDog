import { useTranslation } from 'react-i18next';
import React from 'react';
import { CalendarDays } from 'lucide-react';
import {
    formatCurrency,
    formatDaysUntil,
    formatShortDate,
    getDaysUntil,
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

export default function DashboardHighlights({
    subscriptions = [],
    summary,
    onViewDetails,
    onCategorySelect
}) {
    const { t } = useTranslation();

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

    const currency = nextCharge ? getNextChargeCurrency(nextCharge) : undefined;
    const formattedTotal = formatCurrency(summary?.totalExpectedILS, 'ILS');
    const [, total, cents, suffix] = formattedTotal.match(/^(.*)\.(\d{2})(.*)$/u) || [];

    return (
        <section className="dashboard-highlights">
            <article className="highlight-card highlight-charge">
                <p className="highlight-label">{t("dashboard.expectedThisMonth")}</p>

                <p className="highlight-total" dir="ltr">
                    {cents ? <>{total}<span>.{cents}</span>{suffix}</> : formattedTotal}
                </p>

                <div className="highlight-next">
                    <CalendarDays size={18} aria-hidden="true" />

                    {nextCharge ? (
                        <>
                            <div className="highlight-next-text">
                                <button
                                    type="button"
                                    className="highlight-title"
                                    onClick={() => onViewDetails(nextCharge)}
                                >
                                    {t("dashboard.nextCharge")}
                                    {' · '}
                                    {formatShortDate(getNextChargeDate(nextCharge))}
                                    {' · '}
                                    {nextCharge.name}
                                </button>

                                <p className="highlight-description">
                                    {nextCharge.isShared
                                        ? t("dashboard.yourShareOf", { amount: formatCurrency(
                                            getNextChargeTotalAmount(nextCharge),
                                            currency
                                        ) })
                                        : t(`frequencies.${getNextChargeFrequency(nextCharge)}`, { defaultValue: getFrequencyLabel(getNextChargeFrequency(nextCharge)) })}
                                    {' · '}
                                    {formatDaysUntil(
                                        getDaysUntil(getNextChargeDate(nextCharge))
                                    )}
                                </p>
                            </div>

                            <strong className="highlight-amount">
                                {formatCurrency(
                                    getNextChargeAmount(nextCharge),
                                    currency
                                )}
                            </strong>
                        </>
                    ) : (
                        <p className="highlight-title">{t("dashboard.noUpcomingCharges")}</p>
                    )}
                </div>
            </article>

            <CategoryBreakdown
                subscriptions={subscriptions}
                onCategorySelect={onCategorySelect}
            />
        </section>
    );
}
