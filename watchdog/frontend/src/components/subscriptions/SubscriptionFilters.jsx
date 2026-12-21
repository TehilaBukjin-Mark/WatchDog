import React from 'react';
import { ArrowDownUp } from 'lucide-react';

const statusOptions = [
    { value: 'ALL', label: 'All' },
    { value: 'Active', label: 'Active' },
    { value: 'Trial', label: 'Free trial' },
    { value: 'Introductory', label: 'Intro price' },
    { value: 'Canceled', label: 'Cancelled' }
];

export default function SubscriptionFilters({
    subscriptions = [],
    status,
    onStatusChange,
    sortBy,
    sortOrder,
    onSortChange
}) {
    return (
        <div className="dashboard-filters">
            <div className="dashboard-filter-tabs">
                {statusOptions.map(({ value, label }) => {
                    const count = value === 'ALL'
                        ? subscriptions.length
                        : subscriptions.filter(
                            sub => sub.status === value
                        ).length;

                    return (
                        <button
                            key={value}
                            type="button"
                            className={`dashboard-filter-tab ${
                                status === value ? 'active' : ''
                            }`}
                            aria-pressed={status === value}
                            onClick={() => onStatusChange(value)}
                        >
                            {label}
                            <span>{count}</span>
                        </button>
                    );
                })}
            </div>

            <div className="dashboard-sort">
                <ArrowDownUp size={15} />

                <select
                    aria-label="Sort subscriptions"
                    value={`${sortBy}:${sortOrder}`}
                    onChange={e => {
                        const [field, order] =
                            e.target.value.split(':');

                        onSortChange(field, order);
                    }}
                >
                    <option value="nextBillingDate:asc">
                        Sort: Next charge
                    </option>
                    <option value="nextBillingDate:desc">
                        Latest charge
                    </option>
                    <option value="currentMonthExpectedILS:desc">
                        Cost: High to low
                    </option>
                    <option value="currentMonthExpectedILS:asc">
                        Cost: Low to high
                    </option>
                    <option value="name:asc">
                        Name: A–Z
                    </option>
                    <option value="name:desc">
                        Name: Z–A
                    </option>
                </select>
            </div>
        </div>
    );
}