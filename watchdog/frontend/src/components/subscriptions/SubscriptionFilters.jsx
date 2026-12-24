import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();
    return (
        <>
            <div style={{ marginBottom: 16 }}>
                <div className="dashboard-global-search">
                    <Search size={19} />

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
                            {value === "Trial" ? t("subscriptions.freeTrial") : value === "Introductory" ? t("subscriptions.introPrice") : t(`statuses.${value}`, { defaultValue: label })}
                            <span>{count}</span>
                        </button>
                    );
                })}
            </div>

            <div className="dashboard-sort">
                <ArrowDownUp size={15} />

                <select
                    aria-label={t("subscriptions.sortSubscriptions")}
                    value={`${sortBy}:${sortOrder}`}
                    onChange={e => {
                        const [field, order] =
                            e.target.value.split(':');

                        onSortChange(field, order);
                    }}
                >
                    <option value="nextBillingDate:asc">
                        {t("subscriptions.sortNextCharge")}
                    </option>
                    <option value="nextBillingDate:desc">
                        {t("subscriptions.sortLatestCharge")}
                    </option>
                    <option value="currentMonthExpectedILS:desc">
                        {t("subscriptions.sortCostDesc")}
                    </option>
                    <option value="currentMonthExpectedILS:asc">
                        {t("subscriptions.sortCostAsc")}
                    </option>
                    <option value="name:asc">{t("subscriptions.sortNameAsc")}</option>
                    <option value="name:desc">{t("subscriptions.sortNameDesc")}</option>
                </select>
            </div>
            </div>
        </>
    );
}
