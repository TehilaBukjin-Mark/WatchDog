import { useTranslation } from 'react-i18next';
import React from 'react';
import { Users } from 'lucide-react';
import BrandLogo from './BrandLogo.jsx';

import {
    formatCurrency,
    formatDate,
    getNextChargeDate,
    getFrequencyLabel
} from '../../utils/subscriptions.utils.js';
import { getNotificationTargetId } from '../../utils/notifications.utils.js';
import SubscriptionFilters from './SubscriptionFilters.jsx';
import SubscriptionActionsMenu from './SubscriptionActionsMenu.jsx';


export default function SubscriptionTable({
    subscriptions,
    allSubscriptions,
    searchQuery,
    onSearchChange,
    summary,
    statusFilter,
    onStatusChange,
    sortBy,
    sortOrder,
    onSortChange,
    onResetFilters,
    children,
    onViewDetails,
    onEdit,
    onRequestCancel,
    onRequestLeave,
    onRequestDelete,
    highlightedSubscriptionId,
    isMutating
}) {
    const { t } = useTranslation();

    return (
        <section className="dashboard-table-card">
            <div className="dashboard-table-heading">
                <h2>{t("subscriptions.allSubscriptions")}</h2>

                <p>
                    {t("subscriptions.count", { count: allSubscriptions.length })}
                    {' · '}
                    {t("subscriptions.activeCount", { count: allSubscriptions.filter(sub => sub.status === "Active").length })}
                </p>
            </div>

            <SubscriptionFilters
                searchQuery={searchQuery}
                onSearchChange={onSearchChange}
                subscriptions={allSubscriptions}
                status={statusFilter}
                onStatusChange={onStatusChange}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={onSortChange}
            />

            {children}

            <div className="dashboard-table-scroll">
                <table className="dashboard-table">
                    <thead>
                        <tr>
                            <th>{t("subscriptions.subscription")}</th>
                            <th>{t("subscriptions.status")}</th>
                            <th>{t("subscriptions.billing")}</th>
                            <th>{t("dashboard.nextCharge")}</th>
                            <th>{t("dashboard.expectedThisMonth")}</th>
                            <th aria-label={t("subscriptions.actions")} />
                        </tr>
                    </thead>

                    <tbody>
                        {subscriptions.length === 0 && (
                        <tr>
                            <td colSpan={6} className="dashboard-empty-row">
                                <h3>
                                    {allSubscriptions.length === 0
                                        ? t("subscriptions.noSubscriptions")
                                        : t("subscriptions.noMatchingSubscriptions")}
                                </h3>

                                {allSubscriptions.length > 0 && (
                                    <button
                                        type="button"
                                        className="dashboard-filter-tab"
                                        onClick={onResetFilters}
                                    >
                                        {t("subscriptions.resetFilters")}
                                    </button>
                                )}
                            </td>
                        </tr>
                    )}
                        {subscriptions.map((sub) => {

                            const canceled = sub.status === 'Canceled';
                            const subscriptionId = getNotificationTargetId(sub);

                            return (
                                <tr
                                    key={subscriptionId}
                                    data-subscription-id={subscriptionId}
                                    className={[
                                        canceled
                                            ? 'dashboard-row-canceled'
                                            : '',
                                        highlightedSubscriptionId !== null &&
                                        highlightedSubscriptionId === subscriptionId
                                            ? 'dashboard-row-notification-highlight'
                                            : '',
                                    ].filter(Boolean).join(' ')}
                                >
                                    <td>
                                        <button
                                            type="button"
                                            className="dashboard-service"
                                            onClick={() => onViewDetails(sub)}
                                            disabled={isMutating}
                                        >
                                            <span
                                                className={
                                                    `dashboard-service-icon category-${(sub.category || 'Other').toLowerCase()}`
                                                }
                                            >
                                               <BrandLogo
                                                   icon={sub.icon}
                                                   category={sub.category}
                                                   size={19}
                                               />
                                            </span>

                                            <span className="dashboard-service-text">
                                                <strong>{sub.name}</strong>
                                                <small>
                                                    {sub.isShared && (
                                                        <Users size={11} />
                                                    )}
                                                    {sub.isShared
                                                        ? t("subscriptions.sharedSubscription")
                                                        : t(`categories.${sub.category}`, { defaultValue: sub.category })}
                                                </small>
                                            </span>
                                        </button>
                                    </td>

                                    <td>
                                        <span
                                            className={
                                                `dashboard-status status-${sub.status.toLowerCase()}`
                                            }
                                        >
                                            {t(`statuses.${sub.status}`, { defaultValue: sub.status })}
                                        </span>
                                    </td>

                                    <td>
                                        {t(`frequencies.${sub.offer?.frequency || sub.frequency}`, { defaultValue: getFrequencyLabel(sub.offer?.frequency || sub.frequency) })}
                                        {sub.frequency === 'yearly' &&
                                            sub.installmentsCount > 1 && (
                                                <small className="dashboard-cell-note">
                                                    {t("subscriptions.installments", { count: sub.installmentsCount })}
                                                </small>
                                            )}
                                    </td>

                                    <td>
                                        {canceled
                                            ? '—'
                                            : formatDate(getNextChargeDate(sub))}
                                    </td>

                                    <td className="dashboard-table-price">
                                        {formatCurrency(
                                            canceled ? 0 : sub.currentMonthExpectedILS,
                                            'ILS'
                                        )}

                                        {sub.isShared && (
                                            <small className="dashboard-cell-note">
                                                {t("subscriptions.yourShare")}
                                            </small>
                                        )}
                                    </td>

                                    <td>
                                        <SubscriptionActionsMenu
                                            name={sub.name}
                                            disabled={isMutating}
                                        >
                                                <button
                                                    type="button"
                                                    disabled={isMutating}
                                                    onClick={() => onViewDetails(sub)}
                                                >
                                                    {t("subscriptions.viewDetails")}
                                                </button>

                                                {sub.isOwner && !canceled && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            disabled={isMutating}
                                                            onClick={() => onEdit(sub)}
                                                        >
                                                            {t("common.edit")}
                                                        </button>

                                                        <button
                                                            type="button"
                                                            disabled={isMutating}
                                                            onClick={() => onRequestCancel(sub)}
                                                        >
                                                            {t("subscriptions.cancelSubscription")}
                                                        </button>
                                                    </>
                                                )}

                                                {!sub.isOwner && !canceled && (
                                                    <button
                                                        type="button"
                                                        disabled={isMutating}
                                                        className="dashboard-delete"
                                                        onClick={() => onRequestLeave(sub)}
                                                    >
                                                        {t("subscriptions.leaveAndDelete")}
                                                    </button>
                                                )}

                                                {(sub.isOwner || canceled) && (
                                                    <button
                                                        type="button"
                                                        className="dashboard-delete"
                                                        disabled={isMutating}
                                                        onClick={() => onRequestDelete(sub)}
                                                    >
                                                        {t("common.delete")}
                                                    </button>
                                                )}
                                            </SubscriptionActionsMenu>
                                    </td>
                                </tr>
                            );
                        })}
                    </tbody>
                </table>
            </div>

            <footer className="dashboard-table-footer">
                <span>{t("dashboard.expectedThisMonth")}</span>
                <strong>
                    {formatCurrency(summary?.totalExpectedILS, 'ILS')}
                </strong>
            </footer>
        </section>
    );
}