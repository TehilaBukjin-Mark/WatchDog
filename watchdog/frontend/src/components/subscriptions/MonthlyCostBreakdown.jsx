import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import Modal from '../common/Modal.jsx';
import BrandLogo from './BrandLogo.jsx';
import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';

function groupCharges(charges = []) {
    const groups = new Map();

    for (const charge of charges) {
        const key = `${charge.currency}:${charge.amount}`;
        const existing = groups.get(key);

        if (existing) {
            existing.count += 1;
        } else {
            groups.set(key, {
                amount: charge.amount,
                currency: charge.currency,
                count: 1
            });
        }
    }

    return [...groups.values()];
}

export default function MonthlyCostBreakdown({
    isOpen,
    onClose,
    subscriptions = [],
    summary,
    monthRange,
    onSelect
}) {
    const { t } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();

    const items = subscriptions
        .filter(sub => sub.monthlyBreakdown?.totalExpectedILS > 0)
        .sort((a, b) =>
            b.monthlyBreakdown.totalExpectedILS -
            a.monthlyBreakdown.totalExpectedILS
        );

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={t('monthlyCost.breakdown')}
            size="md"
            className="monthly-cost-modal"
        >
            <p className="monthly-breakdown-period">{monthRange}</p>

            <div className="monthly-breakdown-list">
                {items.length === 0 && (
                    <p className="monthly-breakdown-empty">
                        {t('monthlyCost.empty')}
                    </p>
                )}

                {items.map(sub => (
                    <div className="monthly-breakdown-row" key={sub._id}>
                        <span
    className={`dashboard-service-icon category-${(sub.category || 'Other').toLowerCase()}`}
    aria-hidden="true"
>
    <BrandLogo
        icon={sub.icon}
        category={sub.category}
        size={19}
    />
</span>

                        <div className="monthly-breakdown-details">
                            <button
                                type="button"
                                className="monthly-breakdown-link"
                                onClick={() => onSelect(sub)}
                            >
                                <bdi>{sub.name}</bdi>
                                <ArrowRight size={14} aria-hidden="true" />
                            </button>

                            <p className="monthly-breakdown-calculation">
                                {groupCharges(sub.monthlyBreakdown.charges)
                                    .map(group => t('monthlyCost.calculation', {
                                        count: group.count,
                                        amount: formatDisplayCurrency(
                                            group.amount,
                                            group.currency
                                        )
                                    }))
                                    .join(' + ')}
                            </p>
                        </div>

                        <strong className="monthly-breakdown-amount" dir="ltr">
                            {formatDisplayCurrency(
                                sub.monthlyBreakdown.totalExpectedILS,
                                'ILS'
                            )}
                        </strong>
                    </div>
                ))}
            </div>

            <div className="monthly-breakdown-total">
                <strong>{t('monthlyCost.total')}</strong>
                <strong dir="ltr">
                    {formatDisplayCurrency(summary?.totalExpectedILS ?? 0, 'ILS')}
                </strong>
            </div>
        </Modal>
    );
}
