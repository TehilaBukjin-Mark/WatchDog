import { useTranslation } from 'react-i18next';
import React from 'react';
import { ArrowDownUp, Search, X } from 'lucide-react';
import DropdownSelect from '../common/DropdownSelect.jsx';
import Button from '../common/Button.jsx';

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
    category,
    categoryOptions,
    onCategoryChange,
    ownership,
    ownershipOptions,
    onOwnershipChange,
    onResetFilters,
    sortBy,
    sortOrder,
    onSortChange
}) {
    const { t } = useTranslation();

    const hasFilters =
        status !== 'ALL' ||
        category !== 'ALL' ||
        ownership !== 'ALL' ||
        searchQuery.trim() !== '';

    const translatedStatuses = statusOptions.map(({ value, label }) => {
        const name = value === 'Trial'
            ? t('subscriptions.freeTrial')
            : value === 'Introductory'
                ? t('subscriptions.introPrice')
                : value === 'Canceled'
                    ? t('subscriptions.cancelledLabel')
                    : t(`statuses.${value}`, { defaultValue: label });

        const count = value === 'ALL'
            ? subscriptions.length
            : subscriptions.filter(sub => sub.status === value).length;

        return {
            value,
            label: `${name} ${count}`,
            triggerLabel: name
        };
    });
    return (
        <>
            <div className="dashboard-filters">
            <div className="dashboard-filter-group">
                <Button
                    variant={hasFilters ? 'secondary' : 'primary'}
                    className="dashboard-all-filter"
                    aria-pressed={!hasFilters}
                    onClick={onResetFilters}
                >
                    {t('statuses.ALL', { defaultValue: 'All' })}
                    <span>{subscriptions.length}</span>
                </Button>

                <DropdownSelect
                    label={t('subscriptions.status')}
                    triggerLabel={status === 'ALL'
                        ? t('subscriptions.status')
                        : translatedStatuses.find(option => option.value === status)?.triggerLabel}
                    className={status !== 'ALL' ? 'wd-select--filtered' : ''}
                    value={status}
                    options={translatedStatuses}
                    onChange={onStatusChange}
                />

                <DropdownSelect
                    label={t('subscriptions.filterCategory')}
                    triggerLabel={category === 'ALL'
                        ? t('subscriptions.toolbarCategory')
                        : undefined}
                    className={category !== 'ALL' ? 'wd-select--filtered' : ''}
                    value={category}
                    options={categoryOptions}
                    onChange={onCategoryChange}
                />

                <DropdownSelect
                    label={t('subscriptions.filterOwnership')}
                    triggerLabel={ownership === 'ALL'
                        ? t('subscriptions.toolbarPersonal')
                        : undefined}
                    className={ownership !== 'ALL' ? 'wd-select--filtered' : ''}
                    value={ownership}
                    options={ownershipOptions}
                    onChange={onOwnershipChange}
                />
            </div>

            <div className="dashboard-filter-tools">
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
                triggerLabel={t("subscriptions.toolbarSort")}
                icon={ArrowDownUp}
                value={`${sortBy}:${sortOrder}`}
                options={sortOptions.map(option => ({
                    ...option,
                    label: t(`subscriptions.${SORT_KEYS[option.value]}`, { defaultValue: option.label })
                }))}
                onChange={value => onSortChange(...value.split(':'))}
            />
            </div>
            </div>
        </>
    );
}
