import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';
import { useTranslation } from 'react-i18next';
import { CreditCard as EmptySubscriptionIcon, Crown, UserRound, Users } from 'lucide-react';
import PageEmptyState from '../common/PageEmptyState.jsx';
import React from 'react';
import BrandLogo from './BrandLogo.jsx';

import {
    formatDisplayDate,
    formatShortDate,
    getNextChargeDate,
    getFrequencyLabel,
    getSubscriptionDisplayPrice
} from '../../utils/subscriptions.utils.js';
import { getNotificationTargetId } from '../../utils/notifications.utils.js';
import SubscriptionFilters from './SubscriptionFilters.jsx';
import SubscriptionActionsMenu from './SubscriptionActionsMenu.jsx';


const STATUS_KEYS = {
    Trial: 'subscriptions.freeTrial',
    Introductory: 'subscriptions.introPrice',
    Canceled: 'subscriptions.cancelledLabel'
};

function getServiceNote(sub, t) {
    const category = t(`categories.${sub.category || 'Other'}`, { defaultValue: sub.category || 'Other' });
    if (!sub.isShared) return category;
    const others = Math.max(0, (sub.acceptedParticipantsCount || 1) - 1);
    const shared = others === 0
        ? t('subscriptions.sharedLabel')
        : t('subscriptions.sharedWithOthers', { count: others });
    return (
        <>
            <span>{category} · </span>
            <span className="dashboard-shared-note">
                <Users size={12} aria-hidden="true" />
                <span>{shared}</span>
            </span>
        </>
    );
}

export default function SubscriptionTable({
    tableRef,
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
    onAdd,
    categoryFilter,
    categoryOptions,
    onCategoryChange,
    ownershipFilter,
    ownershipOptions,
    onOwnershipChange,
    onViewDetails,
    onEdit,
    onRequestCancel,
    onRequestLeave,
    onRequestDelete,
    highlightedSubscriptionId,
    isMutating
}) {
    const { t } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();

    return (
        <section ref={tableRef} className={`dashboard-table-card${allSubscriptions.length === 0 ? " dashboard-table-card--empty" : ""}`}>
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
                category={categoryFilter}
                categoryOptions={categoryOptions}
                onCategoryChange={onCategoryChange}
                ownership={ownershipFilter}
                ownershipOptions={ownershipOptions}
                onOwnershipChange={onOwnershipChange}
                onResetFilters={onResetFilters}
                sortBy={sortBy}
                sortOrder={sortOrder}
                onSortChange={onSortChange}
            />



            <div className="dashboard-table-scroll">
                <table className="dashboard-table">
                    <thead>
                        <tr>
                            <th>{t("subscriptions.subscription")}</th>
                            <th>{t("subscriptions.status")}</th>
                            <th>{t("dashboard.nextCharge")}</th>
                            <th>{t("dashboard.subscriptionPrice")}</th>
                            <th aria-label={t("subscriptions.actions")} />
                        </tr>
                    </thead>

                    <tbody>
                        {subscriptions.length === 0 && (
                        <tr>
                            <td colSpan={5} className="dashboard-empty-row">
                                {allSubscriptions.length === 0 ? (
                                    <PageEmptyState
                                        icon={EmptySubscriptionIcon}
                                        title={t("subscriptions.noSubscriptions")}
                                        action={{
                                            label: t('subscriptions.addFirst'),
                                            disabled: isMutating,
                                            onClick: onAdd,
                                        }}
                                    />
                                ) : (
                                    <>
                                        <h3>{t("subscriptions.noMatchingSubscriptions")}</h3>
                                        <button
                                            type="button"
                                            className="dashboard-filter-tab"
                                            onClick={onResetFilters}
                                        >
                                            {t("subscriptions.resetFilters")}
                                        </button>
                                    </>
                                )}
                            </td>
                        </tr>
                    )}
                        {subscriptions.map((sub) => {

                            const canceled = sub.status === 'Canceled';
                            const displayPrice = getSubscriptionDisplayPrice(sub);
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
                                                <span className="dashboard-service-name">
                                                    <strong dir="auto">{sub.name}</strong>
                                                    {sub.isShared && (
                                                        <span className={[
                                                            'dashboard-role',
                                                            sub.isOwner ? 'role-owner' : 'role-member',
                                                            canceled ? 'role-canceled' : ''
                                                        ].filter(Boolean).join(' ')}>
                                                            {sub.isOwner
                                                                ? <Crown size={12} aria-hidden="true" />
                                                                : <UserRound size={12} aria-hidden="true" />}
                                                            {t(sub.isOwner ? 'details.owner' : 'details.member')}
                                                        </span>
                                                    )}
                                                </span>
                                                <small>{getServiceNote(sub, t)}</small>
                                            </span>
                                        </button>
                                    </td>

                                    <td>
                                        <span
                                            className={
                                                `dashboard-status status-${sub.status.toLowerCase()}`
                                            }
                                        >
                                            {t(STATUS_KEYS[sub.status] || `statuses.${sub.status}`, { defaultValue: sub.status })}
                                        </span>
                                    </td>

                                    <td>
                                        {canceled ? '--' : (
                                            <span title={formatDisplayDate(getNextChargeDate(sub))}>
                                                {formatShortDate(getNextChargeDate(sub))}
                                            </span>
                                        )}

                                        <small className="dashboard-cell-note">
                                            {t(`frequencies.${sub.offer?.frequency || sub.frequency}`, { defaultValue: getFrequencyLabel(sub.offer?.frequency || sub.frequency) })}
                                            {sub.frequency === 'yearly' &&
                                                sub.installmentsCount > 1 &&
                                                (" · " + t("subscriptions.installments", { count: sub.installmentsCount }))}
                                        </small>
                                    </td>

                                    <td className="dashboard-table-price">
                                        {displayPrice === null
                                            ? '--'
                                            : formatDisplayCurrency(
                                                displayPrice.amount,
                                                displayPrice.currency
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
                    {formatDisplayCurrency(summary?.totalExpectedILS, 'ILS')}
                </strong>
            </footer>
        </section>
    );
}
