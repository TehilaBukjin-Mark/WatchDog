import React, { useEffect, useRef } from 'react';
import {
    Play,
    Music2,
    Cloud,
    Layers,
    Dumbbell,
    Gamepad2,
    Newspaper,
    CreditCard,
    MoreHorizontal,
    Users
} from 'lucide-react';

import {
    formatCurrency,
    formatDate,
    getFrequencyLabel
} from '../../utils/subscriptions.utils.js';
import SubscriptionFilters from './SubscriptionFilters.jsx';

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
    onRequestDelete,
    isMutating
}) {
    const tableRef = useRef(null);

    useEffect(() => {
        const getOpenMenus = () =>
            tableRef.current?.querySelectorAll(
                '.dashboard-row-actions[open]'
            ) ?? [];

        const handleOutsideClick = (event) => {
            for (const menu of getOpenMenus()) {
                if (!menu.contains(event.target)) {
                    menu.open = false;
                }
            }
        };

        const handleEscape = (event) => {
            if (event.key !== 'Escape') return;

            for (const menu of getOpenMenus()) {
                const containsFocus = menu.contains(document.activeElement);
                menu.open = false;

                if (containsFocus) {
                    menu.querySelector('summary')?.focus();
                }
            }
        };

        document.addEventListener('click', handleOutsideClick, true);
        document.addEventListener('keydown', handleEscape);

        return () => {
            document.removeEventListener('click', handleOutsideClick, true);
            document.removeEventListener('keydown', handleEscape);
        };
    }, []);

    return (
        <section ref={tableRef} className="dashboard-table-card">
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
                            <th>Price</th>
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
                            const currency =
                                sub.offer?.currency || sub.currency;

                            return (
                                <tr
                                    key={sub._id}
                                    className={canceled
                                        ? 'dashboard-row-canceled'
                                        : ''}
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
                                            : formatDate(sub.nextBillingDate)}
                                    </td>

                                    <td className="dashboard-table-price">
                                        {formatCurrency(
                                            sub.isShared
                                                ? sub.personalShare
                                                : sub.totalActivePrice,
                                            currency
                                        )}

                                        {sub.isShared && (
                                            <small className="dashboard-cell-note">
                                                Your share
                                            </small>
                                        )}
                                    </td>

                                    <td>
                                        <details className="dashboard-row-actions">
                                            <summary
                                                aria-label={`Actions for ${sub.name}`}
                                            >
                                                <MoreHorizontal size={19} />
                                            </summary>

                                            <div className="dashboard-row-menu">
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

                                                {sub.isOwner && (
                                                    <button
                                                        type="button"
                                                        className="dashboard-delete"
                                                        disabled={isMutating}
                                                        onClick={() => onRequestDelete(sub)}
                                                    >
                                                        Delete
                                                    </button>
                                                )}
                                            </div>
                                        </details>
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