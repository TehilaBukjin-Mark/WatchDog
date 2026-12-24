import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as subscriptionsApi from '../api/subscriptions.api.js';
import { getApiErrorMessage, shouldRefreshAfterMutationError } from '../utils/api-error.utils.js';

const SHARED_ACTION_ERROR_MESSAGES = {
    VALIDATION_ERROR: 'Please check your input.',
    SELF_INVITATION_NOT_ALLOWED: 'You cannot invite yourself.',
    PARTICIPANT_ALREADY_EXISTS: 'This participant has already been added.',
    NOT_SUBSCRIPTION_OWNER: 'Only the owner can perform this action.',
    FORBIDDEN: 'You do not have permission to perform this action.',
    RESOURCE_NOT_FOUND: 'The requested resource was not found.',
    OWNER_CANNOT_LEAVE: 'The owner cannot leave the subscription.',
    BUSINESS_RULE_VIOLATION: 'This action is not allowed in the current subscription state.',
    NETWORK_ERROR: 'Unable to connect. Please try again.'
};

// Manages subscription details and shared subscription actions.
export default function useSharedSubscription({
    detailsId,
    fetchSubscriptions,
    closeDetailsModal
}) {
    const sharedActionLockRef = useRef(false);
    const detailsSessionRef = useRef(null);

    useLayoutEffect(() => {
        const session = { subscriptionId: detailsId };
        detailsSessionRef.current = session;

        return () => {
            if (detailsSessionRef.current === session) {
                detailsSessionRef.current = null;
            }
        };
    }, [detailsId]);

    const [detailsSubscription, setDetailsSubscription] = useState(null);
    const [detailsError, setDetailsError] = useState('');
    const [detailsReloadKey, setDetailsReloadKey] = useState(0);

    useEffect(() => {
        let ignore = false;

        setDetailsSubscription(null);
        setDetailsError('');

        if (!detailsId) {
            return;
        }

        const loadDetails = async () => {
            try {
                const response = await subscriptionsApi.getSubscriptionById(detailsId);

                if (!ignore) {
                    setDetailsSubscription(response.data);
                }
            } catch (err) {
                if (!ignore) {
                    setDetailsError(getApiErrorMessage(
                        err,
                        'Unable to load subscription details. Please try again.'
                    ));
                }
            }
        };

        loadDetails();

        return () => {
            ignore = true;
        };
    }, [detailsId, detailsReloadKey]);

    const [isSharedActionPending, setIsSharedActionPending] = useState(false);
    const [sharedActionError, setSharedActionError] = useState('');

    const handleSharedAction = async (
        operation,
        { closeAfterSuccess = false, onError } = {}
    ) => {
        if (sharedActionLockRef.current || !detailsId) {
            return false;
        }

        const actionSession = detailsSessionRef.current;

        const isCurrentSession = () =>
            detailsSessionRef.current === actionSession;

        sharedActionLockRef.current = true;
        setIsSharedActionPending(true);
        setSharedActionError('');

        try {
            try {
                await operation();
            } catch (err) {
                const code = err?.error?.code ?? err?.code;
                const message = getApiErrorMessage(
                    err,
                    'Unable to complete the action. Please try again.',
                    SHARED_ACTION_ERROR_MESSAGES,
                    { preferServerMessage: true }
                );

                if (isCurrentSession()) {
                    if (onError) {
                        onError(message, code);
                    } else {
                        setSharedActionError(message);
                    }
                }

                if (shouldRefreshAfterMutationError(err)) {
                    if (isCurrentSession()) {
                        try {
                            const response = await subscriptionsApi.getSubscriptionById(detailsId);

                            if (isCurrentSession()) {
                                setDetailsSubscription(response.data);
                            }
                        } catch (refreshError) {
                            if (isCurrentSession()) {
                                setDetailsSubscription(null);
                                setDetailsError(getApiErrorMessage(
                                    refreshError,
                                    'Unable to refresh subscription details. Please try again.'
                                ));
                            }
                        }
                    }

                    await fetchSubscriptions({ silent: true });
                }

                return false;
            }

            if (!closeAfterSuccess && isCurrentSession()) {
                try {
                    const response = await subscriptionsApi.getSubscriptionById(detailsId);

                    if (isCurrentSession()) {
                        setDetailsSubscription(response.data);
                    }
                } catch {
                    if (isCurrentSession()) {
                        setDetailsSubscription(null);
                        setDetailsReloadKey((key) => key + 1);
                    }
                }
            }

            await fetchSubscriptions({ silent: true });

            if (closeAfterSuccess && isCurrentSession()) {
                closeDetailsModal();
            }

            return isCurrentSession();
        } finally {
            sharedActionLockRef.current = false;
            setIsSharedActionPending(false);
        }
    };

    useEffect(() => {
        setSharedActionError('');
    }, [detailsId]);

    const clearSharedActionError = () => {
        setSharedActionError('');
    };

    const requestClose = () => {
        if (!sharedActionLockRef.current) {
            closeDetailsModal();
        }
    };

    const retryDetails = () => {
        setDetailsReloadKey((key) => key + 1);
    };

    return {
        detailsSubscription,
        detailsError,
        isSharedActionPending,
        sharedActionError,
        clearSharedActionError,
        handleSharedAction,
        requestClose,
        retryDetails
    };
}
