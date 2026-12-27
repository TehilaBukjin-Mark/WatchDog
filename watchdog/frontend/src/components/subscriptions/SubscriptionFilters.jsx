import { useTranslation } from 'react-i18next';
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

const SORT_KEYS = {
    'nextBillingDate:asc': 'sortNextCharge',
    'nextBillingDate:desc': 'sortLatestCharge',
    'currentMonthExpectedILS:desc': 'sortCostDesc',
    'currentMonthExpectedILS:asc': 'sortCostAsc',
    'name:asc': 'sortNameAsc',
    'name:desc': 'sortNameDesc'
};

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
    const { t } = useTranslation();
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
                            {value === "Trial" ? t("subscriptions.freeTrial") : value === "Introductory" ? t("subscriptions.introPrice") : value === "Canceled" ? t("subscriptions.cancelledLabel") : t(`statuses.${value}`, { defaultValue: label })}
                            <span>{count}</span>
                        </button>
                    );
                })}
            </div>

            <div className="dashboard-global-search">
                <Search size={16} />

                <input
                    type="search"
                    placeholder={t("subscriptions.searchPlaceholder")}
                    aria-label={t("subscriptions.searchSubscriptions")}
                    value={searchQuery}
                    onChange={e => onSearchChange(e.target.value)}
                />

                {searchQuery && (
                    <button
                        type="button"
                        aria-label={t("subscriptions.clearSearch")}
                        onClick={() => onSearchChange('')}
                    >
                        <X size={15} />
                    </button>
                )}
            </div>

            <DropdownSelect
                label={t("subscriptions.sortSubscriptions")}
                icon={ArrowDownUp}
                value={`${sortBy}:${sortOrder}`}
                options={sortOptions.map(option => ({
                    ...option,
                    label: t(`subscriptions.${SORT_KEYS[option.value]}`, { defaultValue: option.label })
                }))}
                onChange={value => onSortChange(...value.split(':'))}
            />
            </div>
        </>
    );
}
