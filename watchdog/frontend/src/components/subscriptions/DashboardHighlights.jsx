import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';
import CategoryBreakdown from './CategoryBreakdown.jsx';
import MonthlyCostBreakdown from './MonthlyCostBreakdown.jsx';

export default function DashboardHighlights({
    subscriptions = [],
    summary,
    onCategorySelect,
    onHighlightSubscription
}) {
    const { t, i18n } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();
    const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);

    const total = summary?.totalExpectedILS ?? 0;
    const paid = summary?.paidThroughTodayILS;
    const remaining = summary?.remainingThisMonthILS;
    const hasBreakdown = Number.isFinite(paid) && Number.isFinite(remaining);

    const progress = hasBreakdown && total > 0
        ? Math.min(100, Math.max(0, paid / total * 100))
        : 0;

    const formattedTotal = formatDisplayCurrency(total, 'ILS');
    const [, whole, cents, suffix] =
        formattedTotal.match(/^(.*)\.(\d{2})(.*)$/u) || [];

    const locale = i18n.resolvedLanguage || 'en';
    const dateFormatter = new Intl.DateTimeFormat(locale, {
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC'
    });

    const monthRange = summary?.monthStart && summary?.monthEnd
        ? dateFormatter.formatRange(
            new Date(summary.monthStart),
            new Date(summary.monthEnd)
        )
        : summary?.month || '';

    const today = summary?.asOfDate
        ? dateFormatter.format(new Date(summary.asOfDate))
        : '';

    return (
        <section className="dashboard-highlights">
            <article className="highlight-card highlight-charge monthly-cost-card">
                <div className="monthly-cost-heading">
                    <div>
                        <p className="highlight-label">
                            {t('dashboard.expectedThisMonth')}
                        </p>
                        <p className="monthly-cost-date">{monthRange}</p>
                    </div>

                    <button
                        type="button"
                        className="monthly-cost-open"
                        disabled={!hasBreakdown}
                        onClick={() => setIsBreakdownOpen(true)}
                    >
                        {t('monthlyCost.breakdown')}
                        <ArrowRight size={15} aria-hidden="true" />
                    </button>
                </div>

                <p className="highlight-total" dir="ltr">
                    {cents
                        ? <>{whole}<span>.{cents}</span>{suffix}</>
                        : formattedTotal}
                </p>

                {hasBreakdown && (
                    <div className="monthly-cost-progress-section">
                        <p className="monthly-cost-date">
                            {t('monthlyCost.today', { date: today })}
                        </p>

                        <div
                            className="monthly-cost-progress"
                            role="progressbar"
                            aria-label={t('monthlyCost.throughToday')}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={Math.round(progress)}
                        >
                            <div style={{ width: `${progress}%` }} />
                        </div>

                        <div className="monthly-cost-values">
                            <div>
                                <p>{t('monthlyCost.throughToday')}</p>
                                <strong dir="ltr">
                                    {formatDisplayCurrency(paid, 'ILS')}
                                </strong>
                            </div>
                            <div>
                                <p>{t('monthlyCost.remaining')}</p>
                                <strong dir="ltr">
                                    {formatDisplayCurrency(remaining, 'ILS')}
                                </strong>
                            </div>
                        </div>
                    </div>
                )}
            </article>

            <CategoryBreakdown
                subscriptions={subscriptions}
                onCategorySelect={onCategorySelect}
            />

            <MonthlyCostBreakdown
                isOpen={isBreakdownOpen}
                onClose={() => setIsBreakdownOpen(false)}
                subscriptions={subscriptions}
                summary={summary}
                monthRange={monthRange}
                onSelect={(subscription) => {
                    setIsBreakdownOpen(false);
                    onHighlightSubscription?.(subscription);
                }}
            />
        </section>
    );
}
