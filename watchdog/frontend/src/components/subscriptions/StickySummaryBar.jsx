import React from 'react';
import { Plus } from 'lucide-react';
import Button from '../common/Button.jsx';
import { formatCurrency } from '../../utils/subscriptions.utils.js';

export default function StickySummaryBar({ summary, onAddClick }) {
    if (!summary) {
        return null;
    }

    const {
        month,
        totalExpectedILS = 0,
        exchangeRateUsdToIls = 3.65,
        counts = { active: 0, trial: 0, introductory: 0, canceled: 0 }
    } = summary;

    return (
        <aside className="sticky-summary-bar" aria-label="Monthly Expenses Summary">
            <div className="sticky-summary-inner">
                <div className="sticky-summary-total">
                    <span className="sticky-summary-eyebrow">
                        Expected Monthly Total ({month})
                    </span>
                    <strong className="sticky-summary-amount">
                        {formatCurrency(totalExpectedILS, 'ILS')}
                    </strong>
                    <span className="sticky-summary-rate">
                        Rate: 1 USD = {exchangeRateUsdToIls} ₪
                    </span>
                </div>

                <div className="sticky-summary-counts">
                    <span className="summary-pill summary-pill--active">
                        Active: <strong>{counts.active ?? 0}</strong>
                    </span>
                    <span className="summary-pill summary-pill--trial">
                        Trial: <strong>{counts.trial ?? 0}</strong>
                    </span>
                    <span className="summary-pill summary-pill--intro">
                        Intro: <strong>{counts.introductory ?? 0}</strong>
                    </span>
                    <span className="summary-pill summary-pill--canceled">
                        Canceled: <strong>{counts.canceled ?? 0}</strong>
                    </span>
                </div>

                {onAddClick && (
                    <Button onClick={onAddClick}>
                        <span className="btn-icon-label">
                            <Plus size={16} />
                            Add Subscription
                        </span>
                    </Button>
                )}
            </div>
        </aside>
    );
}