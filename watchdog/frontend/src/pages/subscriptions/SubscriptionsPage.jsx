import { useTranslation } from 'react-i18next';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, useLocation, useNavigate } from 'react-router-dom';
import * as subscriptionsApi from '../../api/subscriptions.api.js';
import Button from '../../components/common/Button.jsx';
import Loading from '../../components/common/Loading.jsx';
import Error from '../../components/common/Error.jsx';
import Toast from '../../components/common/Toast.jsx';
import Modal from '../../components/common/Modal.jsx';
import FormDialogHeading from '../../components/common/FormDialogHeading.jsx';
import SubscriptionTable from '../../components/subscriptions/SubscriptionTable.jsx';
import ConfirmationModal from '../../components/common/ConfirmationModal.jsx';
import SubscriptionDetailsModal from '../../components/subscriptions/SubscriptionDetailsModal.jsx';
import useAuth from '../../hooks/useAuth.js';
import useSharedSubscription from '../../hooks/useSharedSubscription.js';
import SubscriptionFormModal from '../../components/subscriptions/SubscriptionFormModal.jsx';
import { getApiErrorMessage, shouldRefreshAfterMutationError } from '../../utils/api-error.utils.js';
import {
    SUBSCRIPTION_CATEGORIES,
    filterAndSortSubscriptions
} from '../../utils/subscriptions.utils.js';
import { getNotificationTargetId } from '../../utils/notifications.utils.js';
import usePageData, { toSubscriptionsData } from '../../context/PageDataContext.jsx';
import useNotificationHighlight from '../../hooks/useNotificationHighlight.js';
import useLocalizedFormatters from '../../hooks/useLocalizedFormatters.js';
import usePagination from '../../hooks/usePagination.js';
import Pagination from '../../components/common/Pagination.jsx';
import WatchDogPageHeader from '../../components/common/WatchDogPageHeader.jsx';
import ComingUpTimeline from '../../components/subscriptions/ComingUpTimeline.jsx';
import '../../styles/dashboard.css';
import '../../styles/coming-up.css';
import DashboardHighlights from '../../components/subscriptions/DashboardHighlights.jsx';

const CATEGORY_OPTIONS = [
    { value: 'ALL', label: 'All categories' },
    ...SUBSCRIPTION_CATEGORIES.map((category) => ({ value: category, label: category }))
];

const OWNERSHIP_OPTIONS = [
    { value: 'ALL', label: 'Personal & Shared' },
    { value: 'PERSONAL', label: 'Personal only' },
    { value: 'SHARED', label: 'Shared only' }
];

export default function SubscriptionsPage() {
    const { t, i18n } = useTranslation();
    const { formatDisplayCurrency } = useLocalizedFormatters();
    const [searchParams, setSearchParams] = useSearchParams();
    const location = useLocation();
    const navigate = useNavigate();

    const highlightSubscription = (subscription) => {
        navigate(
            {
                pathname: location.pathname,
                search: location.search,
                hash: location.hash
            },
            {
                replace: true,
                state: {
                    ...location.state,
                    notificationTarget: {
                        entityType: 'Subscription',
                        entityId: getNotificationTargetId(subscription)
                    }
                }
            }
        );
    };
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

    const { read: readPageData, write: savePageData, isFirstPage } = usePageData();
    const [savedData] = useState(() => readPageData('subscriptions'));
    const [subscriptions, setSubscriptions] = useState(savedData?.subscriptions ?? []);
    const [summary, setSummary] = useState(savedData?.summary ?? null);
    const [isLoading, setIsLoading] = useState(!savedData);
    const [loadError, setLoadError] = useState('');
    const [actionBanner, setActionBanner] = useState('');
    const [actionError, setActionError] = useState('');
    const closeActionBanner = useCallback(() => setActionBanner(''), []);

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

    const subscriptionTableRef = useRef(null);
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
                const data = toSubscriptionsData(response);
                savePageData('subscriptions', data);
                setSubscriptions(data.subscriptions);
                setSummary(data.summary);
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
    }, [savePageData]);

    useEffect(() => {
        fetchSubscriptions({ silent: Boolean(savedData) });

        return () => {
            subscriptionsRequestRef.current += 1;
        };
    }, [fetchSubscriptions, savedData]);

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
            sortOrder,
            i18n.resolvedLanguage
        ]
    );

    const subscriptionPagination = usePagination(
        filteredSubscriptions,
        JSON.stringify([
            searchQuery,
            statusFilter,
            categoryFilter,
            ownershipFilter,
            sortBy,
            sortOrder,
            i18n.resolvedLanguage
        ]),
        highlightedId === null
            ? -1
            : filteredSubscriptions.findIndex(
                sub => getNotificationTargetId(sub) === highlightedId
            )
    );


    const resetFilters = () => {
        setSearchQuery('');
        setStatusFilter('ALL');
        setCategoryFilter('ALL');
        setOwnershipFilter('ALL');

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


                <Toast message={actionBanner} onClose={closeActionBanner} duration={6000} />

                {actionError && !subscriptionToCancel && !subscriptionToDelete && <Error message={actionError} />}

                {isLoading ? (
                    isFirstPage && <Loading message="Loading your subscriptions..." />
                ) : loadError ? (
                    <Error message={loadError} onRetry={() => fetchSubscriptions()} />
                ) : (
                    <>
                        <WatchDogPageHeader
                            title={t("navigation.subscriptions")}
                            subtitle={t("subscriptions.pageSubtitle")}
                        />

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
                                    <p>
                                        {t("subscriptions.pendingInvitation")}
                                        {pendingInvitation.projectedShare != null && (
                                            <>
                                                {' · '}
                                                {t("subscriptions.estimatedShare", {
                                                    amount: formatDisplayCurrency(
                                                        pendingInvitation.projectedShare,
                                                        pendingInvitation.offer?.currency || pendingInvitation.currency
                                                    )
                                                })}
                                            </>
                                        )}
                                    </p>
                                </div>
                                <Button variant="secondary" onClick={() => openDetailsModal(pendingInvitation)}>
                                    {t("subscriptions.reviewInvitation")}
                                </Button>
                            </section>
                        )}

                        <DashboardHighlights
                            subscriptions={subscriptions}
                            summary={summary}
                            onHighlightSubscription={highlightSubscription}
                            onCategorySelect={(category) => {
                                setCategoryFilter(category);
                                setStatusFilter('ALL');

                                subscriptionTableRef.current?.scrollIntoView({
                                    behavior: window.matchMedia(
                                        '(prefers-reduced-motion: reduce)'
                                    ).matches ? 'auto' : 'smooth',
                                    block: 'start'
                                });
                            }}
                        />

                        <ComingUpTimeline
                            subscriptions={subscriptions}
                            onViewDetails={openDetailsModal}
                        />

                        <SubscriptionTable
                            tableRef={subscriptionTableRef}
                            onAdd={() => {
                                if (mutationLockRef.current) return;
                                setEditingSubscription(null);
                                setFormError('');
                                setIsFormOpen(true);
                            }}
                            searchQuery={searchQuery}
                            onSearchChange={setSearchQuery}
                            subscriptions={subscriptionPagination.paginatedItems}
                            allSubscriptions={subscriptions}
                            summary={summary}
                            statusFilter={statusFilter}
                            onStatusChange={setStatusFilter}
                            categoryFilter={categoryFilter}
                            categoryOptions={CATEGORY_OPTIONS.map(option => ({
                                ...option,
                                label: option.value === 'ALL'
                                    ? t('subscriptions.allCategories')
                                    : t(`categories.${option.value}`, { defaultValue: option.label })
                            }))}
                            onCategoryChange={setCategoryFilter}
                            ownershipFilter={ownershipFilter}
                            ownershipOptions={OWNERSHIP_OPTIONS.map(option => ({
                                ...option,
                                label: t('subscriptions.' + ({
                                    ALL: 'allOwnership',
                                    PERSONAL: 'personalOnly',
                                    SHARED: 'sharedOnly'
                                })[option.value], { defaultValue: option.label })
                            }))}
                            onOwnershipChange={setOwnershipFilter}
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
                        />

                        <Pagination
                            currentPage={subscriptionPagination.currentPage}
                            totalPages={subscriptionPagination.totalPages}
                            onPageChange={subscriptionPagination.goToPage}
                        />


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
                        className="form-dialog"
                        size="lg"
                        title={t("subscriptionActions.detailsTitle", { defaultValue: "Subscription Details" })}
                        header={<FormDialogHeading title={t("subscriptionActions.detailsTitle", { defaultValue: "Subscription Details" })} showDog={false} />}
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
