import { CreditCard as EmptySubscriptionIcon } from 'lucide-react';
import PageEmptyState from '../common/PageEmptyState.jsx';
import EmptyStateButton from '../common/Button.jsx';
import React from 'react';
import BrandLogo from './BrandLogo.jsx';

import {
    formatCurrency,
    formatDisplayDate,
    formatShortDate,
    getNextChargeDate,
    getFrequencyLabel
} from '../../utils/subscriptions.utils.js';
import { getNotificationTargetId } from '../../utils/notifications.utils.js';
import SubscriptionFilters from './SubscriptionFilters.jsx';
import SubscriptionActionsMenu from './SubscriptionActionsMenu.jsx';


const STATUS_LABELS = { Trial: 'Free trial', Introductory: 'Intro price', Canceled: 'Cancelled' };

function getServiceNote(sub) {
    if (!sub.isShared) return sub.category;

    const others = Math.max(0, (sub.acceptedParticipantsCount || 1) - 1);
    if (others === 0) return `${sub.category} · shared`;
    return `${sub.category} · shared with ${others} ${others === 1 ? 'other' : 'others'}`;
}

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
    onAdd,
    children,
    onViewDetails,
    onEdit,
    onRequestCancel,
    onRequestLeave,
    onRequestDelete,
    highlightedSubscriptionId,
    isMutating
}) {

    return (
        <section className={`dashboard-table-card${allSubscriptions.length === 0 ? " dashboard-table-card--empty" : ""}`}>
            <div className="dashboard-table-heading">
                <h2>All subscriptions</h2>

                <p>
                    {allSubscriptions.length} subscriptions
                    {' · '}
                    {allSubscriptions.filter(
                        sub => sub.status === 'Active'
                    ).length} active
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
                            <th>Subscription</th>
                            <th>Status</th>
                            <th>Next charge</th>
                            <th>Expected this month</th>
                            <th aria-label="Actions" />
                        </tr>
                    </thead>

                    <tbody>
                        {subscriptions.length === 0 && (
                        <tr>
                            <td colSpan={5} className="dashboard-empty-row">
                                {allSubscriptions.length === 0 ? (
                                    <PageEmptyState
                                        icon={EmptySubscriptionIcon}
                                        title="No subscriptions yet"
                                    >
                                        <EmptyStateButton
                                            disabled={isMutating}
                                            onClick={onAdd}
                                        >
                                            Add your first subscription
                                        </EmptyStateButton>
                                    </PageEmptyState>
                                ) : (
                                    <>
                                        <h3>No matching subscriptions</h3>
                                        <button
                                            type="button"
                                            className="dashboard-filter-tab"
                                            onClick={onResetFilters}
                                        >
                                            Reset filters
                                        </button>
                                    </>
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
                                                <small>{getServiceNote(sub)}</small>
                                            </span>
                                        </button>
                                    </td>

                                    <td>
                                        <span
                                            className={
                                                `dashboard-status status-${sub.status.toLowerCase()}`
                                            }
                                        >
                                            {STATUS_LABELS[sub.status] || sub.status}
                                        </span>
                                    </td>

                                    <td>
                                        {canceled ? '—' : (
                                            <span title={formatDisplayDate(getNextChargeDate(sub))}>
                                                {formatShortDate(getNextChargeDate(sub))}
                                            </span>
                                        )}

                                        <small className="dashboard-cell-note">
                                            {getFrequencyLabel(
                                                sub.offer?.frequency ||
                                                sub.frequency
                                            )}
                                            {sub.frequency === 'yearly' &&
                                                sub.installmentsCount > 1 &&
                                                ` · ${sub.installmentsCount} installments`}
                                        </small>
                                    </td>

                                    <td className="dashboard-table-price">
                                        {formatCurrency(
                                            canceled ? 0 : sub.currentMonthExpectedILS,
                                            'ILS'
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
                                                    View details
                                                </button>

                                                {sub.isOwner && !canceled && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            disabled={isMutating}
                                                            onClick={() => onEdit(sub)}
                                                        >
                                                            Edit
                                                        </button>

                                                        <button
                                                            type="button"
                                                            disabled={isMutating}
                                                            onClick={() => onRequestCancel(sub)}
                                                        >
                                                            Cancel subscription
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
                                                        Leave &amp; Delete
                                                    </button>
                                                )}

                                                {(sub.isOwner || canceled) && (
                                                    <button
                                                        type="button"
                                                        className="dashboard-delete"
                                                        disabled={isMutating}
                                                        onClick={() => onRequestDelete(sub)}
                                                    >
                                                        Delete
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
                <span>Expected this month</span>
                <strong>
                    {formatCurrency(summary?.totalExpectedILS, 'ILS')}
                </strong>
            </footer>
        </section>
    );
}
