import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as subscriptionsApi from '../../api/subscriptions.api.js';
import Button from '../../components/common/Button.jsx';
import Loading from '../../components/common/Loading.jsx';
import Error from '../../components/common/Error.jsx';
import Modal from '../../components/common/Modal.jsx';
import SubscriptionTable from '../../components/subscriptions/SubscriptionTable.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import SubscriptionDetailsModal from '../../components/subscriptions/SubscriptionDetailsModal.jsx';
import useAuth from '../../hooks/useAuth.js';
import useSharedSubscription from '../../hooks/useSharedSubscription.js';
import SubscriptionFormModal from '../../components/subscriptions/SubscriptionFormModal.jsx';
import SubscriptionChartsCard from '../../components/subscriptions/SubscriptionChartsCard.jsx';
import StickySummaryBar from '../../components/subscriptions/StickySummaryBar.jsx';
import { getApiErrorMessage, shouldRefreshAfterMutationError } from '../../utils/api-error.utils.js';
import {
    SUBSCRIPTION_CATEGORIES,
    SUBSCRIPTION_STATUSES,
    filterAndSortSubscriptions
} from '../../utils/subscriptions.utils.js';
import { getNotificationTargetId } from '../../utils/notifications.utils.js';
import useNotificationHighlight from '../../hooks/useNotificationHighlight.js';
import DashboardHero from '../../components/subscriptions/DashboardHero.jsx';
import '../../styles/dashboard.css';
import DashboardHighlights from '../../components/subscriptions/DashboardHighlights.jsx';

export default function SubscriptionsPage() {
    const { t } = useTranslation();
    const [searchParams, setSearchParams] = useSearchParams();
    const { user } = useAuth();
    const openDetailsModal = (subscription) => {
        setSearchParams((previous) => {
            const next = new URLSearchParams(previous);
            next.set('subscriptionId', subscription._id ?? getNotificationTargetId(subscription));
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
    const searchQuery = searchParams.get('q') || '';

    const setSearchQuery = (value) => {
        setSearchParams(previous => {
            const next = new URLSearchParams(previous);

            if (value) {
                next.set('q', value);
            } else {
                next.delete('q');
            }

            return next;
        }, { replace: true });
    };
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
    const [isLeaveAction, setIsLeaveAction] = useState(false);
    const [isMutating, setIsMutating] = useState(false);
    const [pendingInvitation, setPendingInvitation] = useState(null);

    const resetNotificationFilters = useCallback(() => {
        setStatusFilter('ALL');
        setCategoryFilter('ALL');
        setOwnershipFilter('ALL');
        setPendingInvitation(null);
    }, []);

    const { highlightedId, isNotificationNavigation } = useNotificationHighlight({
        entityType: 'Subscription',
        targetAttribute: 'data-subscription-id',
        isLoading,
        resetFilters: resetNotificationFilters,
        detailParam: 'subscriptionId',
        searchParam: 'q',
    });
    const detailsId = isNotificationNavigation ? null : searchParams.get('subscriptionId');

    const mutationLockRef = useRef(false);
    const subscriptionsRequestRef = useRef(0);

    const fetchSubscriptions = useCallback(async ({ silent = false } = {}) => {
        const requestId = ++subscriptionsRequestRef.current;
        const isLatestRequest = () =>
            subscriptionsRequestRef.current === requestId;

        if (!silent) {
            setIsLoading(true);
        }
        setLoadError('');

        try {
            const response = await subscriptionsApi.getSubscriptions();

            if (isLatestRequest()) {
                setSubscriptions(response?.data?.subscriptions || []);
                setSummary(response?.meta?.summary || null);
                setPendingInvitation(null);
            }
        } catch (err) {
            if (isLatestRequest()) {
                setLoadError(
                    getApiErrorMessage(err, 'Failed to load subscriptions. Please try again.')
                );
            }
        } finally {
            if (isLatestRequest()) {
                setIsLoading(false);
            }
        }
    }, []);

    useEffect(() => {
        fetchSubscriptions();

        return () => {
            subscriptionsRequestRef.current += 1;
        };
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

    const currentUserId = user?._id || user?.id;
    useEffect(() => {
        if (!highlightedId || isLoading || loadError ||
            subscriptions.some((item) => getNotificationTargetId(item) === highlightedId)) return;

        // Pending participants can access invitation details, but are excluded from the list.
        let ignore = false;
        async function fetchPendingInvitation() {
            try {
                const { data: subscription } = await subscriptionsApi.getSubscriptionById(highlightedId);
                if (ignore || !subscription) return;

                const isPending = subscription.participants?.some((participant) =>
                    participant.invitationStatus === 'Pending' &&
                    participant.userId != null &&
                    String(participant.userId) === String(currentUserId)
                );
                if (isPending) setPendingInvitation(subscription);
            } catch {
                // The subscription may no longer be accessible.
            }
        }

        fetchPendingInvitation();
        return () => { ignore = true; };
    }, [highlightedId, isLoading, loadError, subscriptions, currentUserId]);


    const openEditModal = (sub) => {
        setEditingSubscription(sub);
        setFormError('');
        setActionError('');
        setIsFormOpen(true);
    };

    const handleFormSubmit = async (payload) => {
        if (mutationLockRef.current) {
            return;
        }

        mutationLockRef.current = true;
        setIsSubmittingForm(true);
        setActionError('');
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

            if (shouldRefreshAfterMutationError(err)) {
                await fetchSubscriptions({ silent: true });
            }
        } finally {
            mutationLockRef.current = false;
            setIsSubmittingForm(false);
        }
    };

    const handleConfirmCancel = async () => {
        if (!subscriptionToCancel || mutationLockRef.current) {
            return;
        }

        mutationLockRef.current = true;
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

            if (shouldRefreshAfterMutationError(err)) {
                await fetchSubscriptions({ silent: true });
            }
        } finally {
            mutationLockRef.current = false;
            setIsMutating(false);
        }
    };

    const handleConfirmDelete = async () => {
        if (!subscriptionToDelete || mutationLockRef.current) {
            return;
        }

        mutationLockRef.current = true;
        setIsMutating(true);
        setActionError('');
        setActionBanner('');

        try {
            if (!isLeaveAction) {
                await subscriptionsApi.deleteSubscription(subscriptionToDelete._id);
            } else {
                const userId = user?._id ?? user?.id;

                if (!userId) {
                    throw new Error('Current user is unavailable.');
                }

                await subscriptionsApi.removeParticipant(
                    subscriptionToDelete._id,
                    userId
                );
            }
            setActionBanner(
                `Removed "${subscriptionToDelete.name}" from your subscriptions.`
            );
            setSubscriptionToDelete(null);
            await fetchSubscriptions({ silent: true });
        } catch (err) {
            setActionError(
                getApiErrorMessage(err, 'Failed to delete subscription.')
            );

            if (shouldRefreshAfterMutationError(err)) {
                await fetchSubscriptions({ silent: true });
            }
        } finally {
            mutationLockRef.current = false;
            setIsMutating(false);
        }
    };

    return (
        <div className="subscriptions-layout">
            <main className="subscriptions-page">


                {actionBanner && (
                    <div className="status-banner status-banner--success" role="status">
                        {localizeMessage(actionBanner, t)}
                    </div>
                )}

                {actionError && !subscriptionToCancel && !subscriptionToDelete && <Error message={actionError} />}

                {isLoading ? (
                    <Loading message="Loading your subscriptions..." />
                ) : loadError ? (
                    <Error message={loadError} onRetry={() => fetchSubscriptions()} />
                ) : (
                    <>
                        {/* Minimal local charts card */}

                        <DashboardHero summary={summary} />

                        {pendingInvitation && (
                            <section
                                aria-label={t("subscriptions.pendingInvitationLabel")}
                                data-subscription-id={getNotificationTargetId(pendingInvitation)}
                                className={`dashboard-table-card dashboard-invitation-card ${
                                    highlightedId === getNotificationTargetId(pendingInvitation)
                                        ? 'dashboard-invitation-highlight'
                                        : ''
                                }`}
                            >
                                <div>
                                    <h2 dir="auto">{pendingInvitation.name}</h2>
                                    <p>{t("subscriptions.pendingInvitation")}</p>
                                </div>
                                <Button variant="secondary" onClick={() => openDetailsModal(pendingInvitation)}>
                                    {t("subscriptions.reviewInvitation")}
                                </Button>
                            </section>
                        )}

                        <DashboardHighlights
                            subscriptions={subscriptions}
                            onViewDetails={openDetailsModal}
                            onCategorySelect={(category) => {
                                setCategoryFilter(previous =>
                                    previous === category ? 'ALL' : category
                                );
                                setStatusFilter('ALL');
                            }}
                        />

                        <SubscriptionTable
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            subscriptions={filteredSubscriptions}
                            allSubscriptions={subscriptions}
                            summary={summary}
                            statusFilter={statusFilter}
                            onStatusChange={setStatusFilter}
                            sortBy={sortBy}
                            sortOrder={sortOrder}
                            onSortChange={(field, order) => {
                                setSortBy(field);
                                setSortOrder(order);
                            }}
                            onResetFilters={resetFilters}
                            onViewDetails={openDetailsModal}
                            onEdit={openEditModal}
                            onRequestCancel={setSubscriptionToCancel}
                            onRequestLeave={(sub) => {
                                setActionError('');
                                setIsLeaveAction(true);
                                setSubscriptionToDelete(sub);
                            }}
                            onRequestDelete={(sub) => {
                                setActionError('');
                                setIsLeaveAction(false);
                                setSubscriptionToDelete(sub);
                            }}
                            highlightedSubscriptionId={highlightedId}
                            isMutating={isMutating}
                        >
                            <details className="dashboard-advanced-filters">
                                <summary>{t("subscriptions.moreFilters")}</summary>

                                <div className="dashboard-advanced-controls">

                                    <select
                                        aria-label={t("subscriptions.filterCategory")}
                                        value={categoryFilter}
                                        onChange={e => setCategoryFilter(e.target.value)}
                                    >
                                        <option value="ALL">{t("subscriptions.allCategories")}</option>

                                        {SUBSCRIPTION_CATEGORIES.map(category => (
                                            <option key={category} value={category}>
                                                {t(`categories.${category}`, { defaultValue: category })}
                                            </option>
                                        ))}
                                    </select>

                                    <select
                                        aria-label={t("subscriptions.filterOwnership")}
                                        value={ownershipFilter}
                                        onChange={e => setOwnershipFilter(e.target.value)}
                                    >
                                        <option value="ALL">{t("subscriptions.allOwnership")}</option>
                                        <option value="PERSONAL">{t("subscriptions.personalOnly")}</option>
                                        <option value="SHARED">{t("subscriptions.sharedOnly")}</option>
                                    </select>

                                    {hasActiveFilters && (
                                        <button
                                            type="button"
                                            className="dashboard-filter-tab"
                                            onClick={resetFilters}
                                        >
                                            {t("subscriptions.reset")}
                                        </button>
                                    )}
                                </div>
                            </details>
                        </SubscriptionTable>


                    </>
                )}
            </main>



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
                        title={t("subscriptionActions.detailsTitle", { defaultValue: "Subscription Details" })}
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
                    if (!mutationLockRef.current) {
                        setIsFormOpen(false);
                        setEditingSubscription(null);
                    }
                }}
                onSubmit={handleFormSubmit}
                subscriptionToEdit={editingSubscription}
                isSubmitting={isSubmittingForm}
                apiError={formError}
            />

            {/* Cancel Confirmation Modal */}
            <ConfirmationModal
                isOpen={subscriptionToCancel !== null}
                onClose={() => {
                    if (!mutationLockRef.current) {
                        setSubscriptionToCancel(null);
                        setActionError('');
                    }
                }}
                onConfirm={handleConfirmCancel}
                title={t("subscriptionActions.cancelTitle", { defaultValue: "Cancel Subscription" })}
                cancelLabel={t("subscriptionActions.keepActive", { defaultValue: "Keep Active" })}
                confirmLabel={t("subscriptionActions.confirmCancel", { defaultValue: "Confirm Cancellation" })}
                pendingLabel={t("subscriptionActions.canceling", { defaultValue: "Canceling..." })}
                isPending={isMutating}
            >
                {actionError && <Error message={actionError} />}
                <p>
                    {t("subscriptionActions.cancelPrefix", { defaultValue: "Are you sure you want to mark" })}{' '}
                    <strong><bdi>{subscriptionToCancel?.name}</bdi></strong>{' '}{t("subscriptionActions.asCanceled", { defaultValue: "as" })}{' '}<strong>{t("statuses.Canceled")}</strong>?{" "}
                    {t("subscriptionActions.cancelHint", { defaultValue: "Remember to also cancel directly with the service provider. The record will be kept for 30 days." })}
                </p>
            </ConfirmationModal>

            {/* Deletion Confirmation Modal */}
            <ConfirmationModal
                isOpen={subscriptionToDelete !== null}
                onClose={() => {
                    if (!mutationLockRef.current) {
                        setSubscriptionToDelete(null);
                        setActionError('');
                    }
                }}
                onConfirm={handleConfirmDelete}
                title={isLeaveAction ? t("subscriptionActions.leaveTitle", { defaultValue: "Leave & Delete Subscription" }) : t("subscriptionActions.deleteTitle", { defaultValue: "Delete Subscription" })}
                cancelLabel={t("subscriptionActions.keepSubscription", { defaultValue: "Keep Subscription" })}
                confirmLabel={isLeaveAction ? t("subscriptionActions.leaveDelete", { defaultValue: "Leave & Delete" }) : t("subscriptionActions.delete", { defaultValue: "Delete" })}
                pendingLabel={isLeaveAction ? t("subscriptionActions.leaving", { defaultValue: "Leaving..." }) : t("subscriptionActions.deleting", { defaultValue: "Deleting..." })}
                isPending={isMutating}
            >
                {actionError && <Error message={actionError} />}
                <p>
                    {isLeaveAction ? t("subscriptionActions.leaveRemove", { defaultValue: "Leave and remove" }) : t("subscriptionActions.remove", { defaultValue: "Remove" })}{' '}
                    <strong><bdi>{subscriptionToDelete?.name}</bdi></strong>{' '}
                    {t("subscriptionActions.removeSuffix", { defaultValue: "from your subscriptions?" })}
                    {isLeaveAction && (
                        <>{" "}{t("subscriptionActions.leaveHint", { defaultValue: "Your membership will end and the remaining participants' shares will be recalculated." })}</>
                    )}
                    {subscriptionToDelete?.status === 'Canceled' && (
                        <>{" "}{t("subscriptionActions.canceledHint", { defaultValue: "This will only remove the subscription from your list." })}</>
                    )}
                    {subscriptionToDelete?.isOwner &&
                        subscriptionToDelete?.isShared &&
                        subscriptionToDelete?.status !== 'Canceled' && (
                            <>{" "}{t("subscriptionActions.sharedHint", { defaultValue: "The subscription will be canceled for all participants and removed from your list. Other participants will be notified." })}</>
                        )}
                </p>
            </ConfirmationModal>
        </div>
    );
}
