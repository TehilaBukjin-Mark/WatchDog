import React from 'react';
import { ArrowDownUp, Search, X } from 'lucide-react';
import DropdownSelect from '../common/DropdownSelect.jsx';

const statusOptions = [
    { value: 'ALL', label: 'All' },
    { value: 'Active', label: 'Active' },
    { value: 'Trial', label: 'Free trial' },
    { value: 'Introductory', label: 'Intro price' },
    { value: 'Canceled', label: 'Cancelled' }
];

// Each value is "<sort field>:<direction>".
const sortOptions = [
    { value: 'nextBillingDate:asc', label: 'Next charge' },
    { value: 'nextBillingDate:desc', label: 'Latest charge' },
    { value: 'currentMonthExpectedILS:desc', label: 'Cost: high to low' },
    { value: 'currentMonthExpectedILS:asc', label: 'Cost: low to high' },
    { value: 'name:asc', label: 'Name: A–Z' },
    { value: 'name:desc', label: 'Name: Z–A' }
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

            <div className="dashboard-global-search">
                <Search size={16} />

                <input
                    type="search"
                    placeholder="Sniff out a name or date"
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

            <DropdownSelect
                label="Sort subscriptions"
                icon={ArrowDownUp}
                value={`${sortBy}:${sortOrder}`}
                options={sortOptions}
                onChange={value => onSortChange(...value.split(':'))}
            />
            </div>
        </>
    );
}
