import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, Plus, RotateCcw } from 'lucide-react';
import * as subscriptionsApi from '../../api/subscriptions.api.js';
import Button from '../../components/common/Button.jsx';
import Loading from '../../components/common/Loading.jsx';
import Error from '../../components/common/Error.jsx';
import Modal from '../../components/common/Modal.jsx';
import SubscriptionCard from '../../components/subscriptions/SubscriptionCard.jsx';
import SubscriptionDetailsModal from '../../components/subscriptions/SubscriptionDetailsModal.jsx';
import useAuth from '../../hooks/useAuth.js';
import useSharedSubscription from '../../hooks/useSharedSubscription.js';
import SubscriptionFormModal from '../../components/subscriptions/SubscriptionFormModal.jsx';
import SubscriptionChartsCard from '../../components/subscriptions/SubscriptionChartsCard.jsx';
import StickySummaryBar from '../../components/subscriptions/StickySummaryBar.jsx';
import { getApiErrorMessage } from '../../utils/auth.utils.js';
import {
    SUBSCRIPTION_CATEGORIES,
    SUBSCRIPTION_STATUSES,
    filterAndSortSubscriptions
} from '../../utils/subscriptions.utils.js';

export default function SubscriptionsPage() {
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();
    const detailsId = searchParams.get('subscriptionId');
    const openDetailsModal = (subscription) => {
        setSearchParams((previous) => {
            const next = new URLSearchParams(previous);
            next.set('subscriptionId', subscription._id);
            return next;
        });
    };

    const closeDetailsModal = () => {
        setSearchParams((previous) => {
            const next = new URLSearchParams(previous);
            next.delete('subscriptionId');
            return next;
        }, { replace: true });
    };

    const [subscriptions, setSubscriptions] = useState([]);
    const [summary, setSummary] = useState(null);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [actionBanner, setActionBanner] = useState('');
    const [actionError, setActionError] = useState('');

    // Local filter, search & sort state
    const [searchQuery, setSearchQuery] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [categoryFilter, setCategoryFilter] = useState('ALL');
    const [ownershipFilter, setOwnershipFilter] = useState('ALL');
    const [sortBy, setSortBy] = useState('nextBillingDate');
    const [sortOrder, setSortOrder] = useState('asc');

    // Add / Edit modal state
    const [isFormOpen, setIsFormOpen] = useState(false);
    const [editingSubscription, setEditingSubscription] = useState(null);
    const [isSubmittingForm, setIsSubmittingForm] = useState(false);
    const [formError, setFormError] = useState('');

    // Cancel & Delete confirmation dialogs
    const [subscriptionToCancel, setSubscriptionToCancel] = useState(null);
    const [subscriptionToDelete, setSubscriptionToDelete] = useState(null);
    const [isMutating, setIsMutating] = useState(false);

    const fetchSubscriptions = useCallback(async ({ silent = false } = {}) => {
        if (!silent) {
            setIsLoading(true);
        }
        setLoadError('');

        try {
            const response = await subscriptionsApi.getSubscriptions();
            setSubscriptions(response?.data?.subscriptions || []);
            setSummary(response?.meta?.summary || null);
        } catch (err) {
            setLoadError(
                getApiErrorMessage(err, 'Failed to load subscriptions. Please try again.')
            );
        } finally {
            if (!silent) {
                setIsLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        fetchSubscriptions();
    }, [fetchSubscriptions]);

    // Support opening Add modal via query param (?add=1) from global StickyAdd
    useEffect(() => {
        if (searchParams.get('add') === '1') {
            setEditingSubscription(null);
            setFormError('');
            setIsFormOpen(true);
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete('add');
            setSearchParams(nextParams, { replace: true });
        }
    }, [searchParams, setSearchParams]);

    const {
        detailsSubscription,
        detailsError,
        isSharedActionPending,
        sharedActionError,
        clearSharedActionError,
        handleSharedAction,
        requestClose,
        retryDetails
    } = useSharedSubscription({
        detailsId,
        fetchSubscriptions,
        closeDetailsModal
    });

    const filteredSubscriptions = useMemo(
        () =>
            filterAndSortSubscriptions(subscriptions, {
                search: searchQuery,
                status: statusFilter,
                category: categoryFilter,
                ownership: ownershipFilter,
                sortBy,
                sortOrder
            }),
        [
            subscriptions,
            searchQuery,
            statusFilter,
            categoryFilter,
            ownershipFilter,
            sortBy,
            sortOrder
        ]
    );

    const hasActiveFilters =
        searchQuery.trim() !== '' ||
        statusFilter !== 'ALL' ||
        categoryFilter !== 'ALL' ||
        ownershipFilter !== 'ALL';

    const resetFilters = () => {
        setSearchQuery('');
        setStatusFilter('ALL');
        setCategoryFilter('ALL');
        setOwnershipFilter('ALL');
        setSortBy('nextBillingDate');
        setSortOrder('asc');
    };

    const openCreateModal = () => {
        setEditingSubscription(null);
        setFormError('');
        setActionError('');
        setIsFormOpen(true);
    };

    const openEditModal = (sub) => {
        setEditingSubscription(sub);
        setFormError('');
        setActionError('');
        setIsFormOpen(true);
    };

    const handleFormSubmit = async (payload) => {
        setIsSubmittingForm(true);
        setFormError('');
        setActionBanner('');

        try {
            if (editingSubscription) {
                await subscriptionsApi.updateSubscription(editingSubscription._id, payload);
                setActionBanner(`Updated "${payload.name}" successfully.`);
            } else {
                await subscriptionsApi.createSubscription(payload);
                setActionBanner(`Added "${payload.name}" to your subscriptions.`);
            }
            setIsFormOpen(false);
            setEditingSubscription(null);
            await fetchSubscriptions({ silent: true });
        } catch (err) {
            setFormError(
                getApiErrorMessage(err, 'Could not save subscription. Please check your input.')
            );
        } finally {
            setIsSubmittingForm(false);
        }
    };

    const handleConfirmCancel = async () => {
        if (!subscriptionToCancel) {
            return;
        }
        setIsMutating(true);
        setActionError('');
        setActionBanner('');

        try {
            await subscriptionsApi.cancelSubscription(subscriptionToCancel._id);
            setActionBanner(
                `Marked "${subscriptionToCancel.name}" as Canceled. It will remain visible for 30 days.`
            );
            setSubscriptionToCancel(null);
            await fetchSubscriptions({ silent: true });
        } catch (err) {
            setActionError(
                getApiErrorMessage(err, 'Failed to cancel subscription.')
            );
            setSubscriptionToCancel(null);
        } finally {
            setIsMutating(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!subscriptionToDelete) {
            return;
        }
        setIsMutating(true);
        setActionError('');
        setActionBanner('');

        try {
            await subscriptionsApi.deleteSubscription(subscriptionToDelete._id);
            setActionBanner(`Permanently deleted "${subscriptionToDelete.name}".`);
            setSubscriptionToDelete(null);
            await fetchSubscriptions({ silent: true });
        } catch (err) {
            setActionError(
                getApiErrorMessage(err, 'Failed to delete subscription.')
            );
            setSubscriptionToDelete(null);
        } finally {
            setIsMutating(false);
        }
    };

    return (
        <div className="subscriptions-layout">
            <main className="subscriptions-page">
                <header className="subscriptions-header">
                    <div>
                        <h1>Subscriptions & Recurring Expenses</h1>
                        <p className="subscriptions-subtitle">
                            Track personal and shared subscriptions, promotional trials, and monthly cashflow.
                        </p>
                    </div>

                    <Button onClick={openCreateModal}>
                        <span className="btn-icon-label">
                            <Plus size={16} />
                            Add Subscription
                        </span>
                    </Button>
                </header>

                {actionBanner && (
                    <div className="status-banner status-banner--success" role="status">
                        {actionBanner}
                    </div>
                )}

                {actionError && <Error message={actionError} />}

                {isLoading ? (
                    <Loading message="Loading your subscriptions..." />
                ) : loadError ? (
                    <Error message={loadError} onRetry={() => fetchSubscriptions()} />
                ) : (
                    <>
                        {/* Minimal local charts card */}
                        <SubscriptionChartsCard subscriptions={subscriptions} />

                        {/* Local Search, Filter & Sort Toolbar */}
                        <section className="sub-toolbar" aria-label="Search and filter subscriptions">
                            <div className="sub-search-box">
                                <Search size={16} className="sub-search-icon" />
                                <input
                                    type="search"
                                    placeholder="Search by service name or category..."
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    aria-label="Search subscriptions"
                                />
                            </div>

                            <div className="sub-filters-row">
                                <select
                                    value={statusFilter}
                                    onChange={(e) => setStatusFilter(e.target.value)}
                                    aria-label="Filter by status"
                                >
                                    <option value="ALL">All Statuses</option>
                                    {SUBSCRIPTION_STATUSES.map((status) => (
                                        <option key={status} value={status}>
                                            {status}
                                        </option>
                                    ))}
                                </select>

                                <select
                                    value={categoryFilter}
                                    onChange={(e) => setCategoryFilter(e.target.value)}
                                    aria-label="Filter by category"
                                >
                                    <option value="ALL">All Categories</option>
                                    {SUBSCRIPTION_CATEGORIES.map((category) => (
                                        <option key={category} value={category}>
                                            {category}
                                        </option>
                                    ))}
                                </select>

                                <select
                                    value={ownershipFilter}
                                    onChange={(e) => setOwnershipFilter(e.target.value)}
                                    aria-label="Filter by type"
                                >
                                    <option value="ALL">Personal & Shared</option>
                                    <option value="PERSONAL">Personal Only</option>
                                    <option value="SHARED">Shared Only</option>
                                </select>

                                <select
                                    value={`${sortBy}:${sortOrder}`}
                                    onChange={(e) => {
                                        const [nextSort, nextOrder] = e.target.value.split(':');
                                        setSortBy(nextSort);
                                        setSortOrder(nextOrder);
                                    }}
                                    aria-label="Sort subscriptions"
                                >
                                    <option value="nextBillingDate:asc">Next Billing (Soonest)</option>
                                    <option value="nextBillingDate:desc">Next Billing (Latest)</option>
                                    <option value="currentMonthExpectedILS:desc">
                                        Monthly Cost (High → Low)
                                    </option>
                                    <option value="currentMonthExpectedILS:asc">
                                        Monthly Cost (Low → High)
                                    </option>
                                    <option value="name:asc">Name (A → Z)</option>
                                    <option value="name:desc">Name (Z → A)</option>
                                </select>

                                {hasActiveFilters && (
                                    <Button variant="secondary" onClick={resetFilters}>
                                        <span className="btn-icon-label">
                                            <RotateCcw size={14} />
                                            Reset
                                        </span>
                                    </Button>
                                )}
                            </div>
                        </section>

                        {/* Subscriptions List / Empty States */}
                        {subscriptions.length === 0 ? (
                            <section className="sub-empty-state">
                                <h2>No subscriptions yet</h2>
                                <p>
                                    Add your first recurring service to track upcoming charges, trials, and monthly expenses.
                                </p>
                                <Button onClick={openCreateModal}>
                                    <span className="btn-icon-label">
                                        <Plus size={16} />
                                        Add First Subscription
                                    </span>
                                </Button>
                            </section>
                        ) : filteredSubscriptions.length === 0 ? (
                            <section className="sub-empty-state">
                                <h2>No matching subscriptions</h2>
                                <p>Try clearing your search term or adjusting the filters.</p>
                                <Button variant="secondary" onClick={resetFilters}>
                                    Reset Filters
                                </Button>
                            </section>
                        ) : (
                            <section className="sub-list" aria-label="Subscriptions list">
                                {filteredSubscriptions.map((sub) => (
                                    <SubscriptionCard
                                        key={sub._id}
                                        subscription={sub}
                                        onViewDetails={openDetailsModal}
                                        onEdit={openEditModal}
                                        onRequestCancel={setSubscriptionToCancel}
                                        onRequestDelete={setSubscriptionToDelete}
                                        isMutating={isMutating}
                                    />
                                ))}
                            </section>
                        )}
                    </>
                )}
            </main>

            {/* Sticky Monthly Summary Bar */}
            {!isLoading && !loadError && (
                <StickySummaryBar summary={summary} onAddClick={openCreateModal} />
            )}

            {/* Subscription Details Modal */}
            {detailsId && (
                detailsSubscription?._id === detailsId ? (
                    <SubscriptionDetailsModal
                        key={detailsId}
                        isOpen
                        onClose={requestClose}
                        subscription={detailsSubscription}
                        currentUserId={user?._id ?? user?.id}
                        onSharedAction={handleSharedAction}
                        isActionPending={isSharedActionPending}
                        actionError={sharedActionError}
                        onClearActionError={clearSharedActionError}
                    />
                ) : (
                    <Modal
                        isOpen
                        onClose={requestClose}
                        title="Subscription Details"
                    >
                        {detailsError ? (
                            <Error
                                message={detailsError}
                                onRetry={retryDetails}
                            />
                        ) : (
                            <Loading message="Loading subscription details..." />
                        )}
                    </Modal>
                )
            )}

            {/* Add / Edit Subscription Modal */}
            <SubscriptionFormModal
                isOpen={isFormOpen}
                onClose={() => {
                    setIsFormOpen(false);
                    setEditingSubscription(null);
                }}
                onSubmit={handleFormSubmit}
                subscriptionToEdit={editingSubscription}
                isSubmitting={isSubmittingForm}
                apiError={formError}
            />

            {/* Cancel Confirmation Modal */}
            <Modal
                isOpen={subscriptionToCancel !== null}
                onClose={() => setSubscriptionToCancel(null)}
                title="Cancel Subscription"
            >
                <p>
                    Are you sure you want to mark{' '}
                    <strong>{subscriptionToCancel?.name}</strong> as <strong>Canceled</strong>?
                    Remember to also cancel directly with the service provider. The record will be kept for 30 days.
                </p>
                <div className="sub-form-actions">
                    <Button
                        variant="secondary"
                        onClick={() => setSubscriptionToCancel(null)}
                        disabled={isMutating}
                    >
                        Keep Active
                    </Button>
                    <Button
                        variant="danger"
                        onClick={handleConfirmCancel}
                        disabled={isMutating}
                    >
                        {isMutating ? 'Canceling...' : 'Confirm Cancellation'}
                    </Button>
                </div>
            </Modal>

            {/* Extra Confirmation Modal for Manual Permanent Deletion */}
            <Modal
                isOpen={subscriptionToDelete !== null}
                onClose={() => setSubscriptionToDelete(null)}
                title="Permanently Delete Subscription"
            >
                <p>
                    This action cannot be undone. Are you sure you want to permanently delete{' '}
                    <strong>{subscriptionToDelete?.name}</strong> from WatchDog?
                </p>
                <div className="sub-form-actions">
                    <Button
                        variant="secondary"
                        onClick={() => setSubscriptionToDelete(null)}
                        disabled={isMutating}
                    >
                        Keep Subscription
                    </Button>
                    <Button
                        variant="danger"
                        onClick={handleConfirmDelete}
                        disabled={isMutating}
                    >
                        {isMutating ? 'Deleting...' : 'Yes, Delete Permanently'}
                    </Button>
                </div>
            </Modal>
        </div>
    );
}
