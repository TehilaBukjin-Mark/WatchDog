import React from 'react';
import {
    Play,
    Music2,
    Cloud,
    Layers,
    Dumbbell,
    Gamepad2,
    Newspaper,
    CreditCard,

    Users
} from 'lucide-react';

import {
    formatCurrency,
    formatDate,
    getNextChargeDate,
    getFrequencyLabel
} from '../../utils/subscriptions.utils.js';
import { getNotificationTargetId } from '../../utils/notifications.utils.js';
import SubscriptionFilters from './SubscriptionFilters.jsx';
import SubscriptionActionsMenu from './SubscriptionActionsMenu.jsx';

const categoryIcons = {
    Streaming: Play,
    Music: Music2,
    Cloud,
    Software: Layers,
    Fitness: Dumbbell,
    Gaming: Gamepad2,
    News: Newspaper,
    Other: CreditCard
};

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

    return (
        <section className="dashboard-table-card">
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
                            <th>Billing</th>
                            <th>Next charge</th>
                            <th>Expected this month</th>
                            <th aria-label="Actions" />
                        </tr>
                    </thead>

                    <tbody>
                        {subscriptions.length === 0 && (
                        <tr>
                            <td colSpan={6} className="dashboard-empty-row">
                                <h3>
                                    {allSubscriptions.length === 0
                                        ? 'No subscriptions yet'
                                        : 'No matching subscriptions'}
                                </h3>

                                {allSubscriptions.length > 0 && (
                                    <button
                                        type="button"
                                        className="dashboard-filter-tab"
                                        onClick={onResetFilters}
                                    >
                                        Reset filters
                                    </button>
                                )}
                            </td>
                        </tr>
                    )}
                        {subscriptions.map((sub) => {
                            const Icon =
                                categoryIcons[sub.category] || CreditCard;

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
                                                <Icon size={19} />
                                            </span>

                                            <span className="dashboard-service-text">
                                                <strong>{sub.name}</strong>
                                                <small>
                                                    {sub.isShared && (
                                                        <Users size={11} />
                                                    )}
                                                    {sub.isShared
                                                        ? 'Shared subscription'
                                                        : sub.category}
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
                                            {sub.status}
                                        </span>
                                    </td>

                                    <td>
                                        {getFrequencyLabel(
                                            sub.offer?.frequency ||
                                            sub.frequency
                                        )}
                                        {sub.frequency === 'yearly' &&
                                            sub.installmentsCount > 1 && (
                                                <small className="dashboard-cell-note">
                                                    {sub.installmentsCount} installments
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
                                                Your share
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