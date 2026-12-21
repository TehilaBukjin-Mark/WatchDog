import React from 'react';
import { ArrowDownUp, Search, X } from 'lucide-react';

const statusOptions = [
    { value: 'ALL', label: 'All' },
    { value: 'Active', label: 'Active' },
    { value: 'Trial', label: 'Free trial' },
    { value: 'Introductory', label: 'Intro price' },
    { value: 'Canceled', label: 'Cancelled' }
];

export default function SubscriptionFilters({
    subscriptions = [],
    searchQuery = '',
    onSearchChange,
    status,
    onStatusChange,
    sortBy,
    sortOrder,
    onSortChange
}) {
    return (
        <>
            <div style={{ marginBottom: 16 }}>
                <div className="dashboard-global-search">
                    <Search size={19} />

                    <input
                        type="search"
                        placeholder="Sniff out a subscription or date..."
                        aria-label="Search subscriptions"
                        value={searchQuery}
                        onChange={e => onSearchChange(e.target.value)}
                    />

                    {searchQuery && (
                        <button
                            type="button"
                            aria-label="Clear search"
                            onClick={() => onSearchChange('')}
                        >
                            <X size={15} />
                        </button>
                    )}
                </div>
            </div>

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
                        Name: AΓאףZ
                    </option>
                    <option value="name:desc">
                        Name: ZΓאףA
                    </option>
                </select>
            </div>
            </div>
        </>
    );
}
