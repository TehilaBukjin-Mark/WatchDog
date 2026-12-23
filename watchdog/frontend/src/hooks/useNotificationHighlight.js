import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { scrollNotificationTargetIntoView } from '../utils/notifications.utils.js';

export default function useNotificationHighlight({
    entityType,
    targetAttribute,
    isLoading,
    resetFilters,
    detailParam,
    searchParam,
}) {
    const location = useLocation();
    const navigate = useNavigate();
    const notificationTarget = location.state?.notificationTarget;
    const incomingId = notificationTarget?.entityType === entityType
        ? notificationTarget.entityId
        : null;
    const [activeTarget, setActiveTarget] = useState(null);
    const consumedEntry = useRef(null);
    const scrolledTarget = useRef(null);

    useEffect(() => {
        if (incomingId == null || consumedEntry.current === location.key) return;

        resetFilters();
        setActiveTarget({ id: String(incomingId), entryKey: location.key });
    }, [incomingId, location.key, resetFilters]);

    useEffect(() => {
        // Consume the navigation only after the target is captured in local state.
        if (incomingId == null || activeTarget?.entryKey !== location.key ||
            consumedEntry.current === location.key) return;

        consumedEntry.current = location.key;
        const search = new URLSearchParams(location.search);
        search.delete(detailParam);
        if (searchParam) search.delete(searchParam);

        const remainingState = { ...location.state };
        delete remainingState.notificationTarget;
        navigate(
            { pathname: location.pathname, search: search.toString(), hash: location.hash },
            { replace: true, state: Object.keys(remainingState).length ? remainingState : null }
        );
    }, [activeTarget, incomingId, location, navigate, detailParam, searchParam]);

    useEffect(() => {
        // Retry after a render if the target has not mounted yet.
        if (isLoading || !activeTarget || scrolledTarget.current === activeTarget) return;

        if (scrollNotificationTargetIntoView(targetAttribute, activeTarget.id)) {
            scrolledTarget.current = activeTarget;
        }
    });

    useEffect(() => {
        if (!activeTarget) return;

        function clearHighlight() {
            document.removeEventListener('click', clearHighlight, true);
            setActiveTarget(null);
        }

        // Capture clicks even when a page control stops propagation.
        const timer = window.setTimeout(() => {
            document.addEventListener('click', clearHighlight, true);
        }, 0);

        return () => {
            window.clearTimeout(timer);
            document.removeEventListener('click', clearHighlight, true);
        };
    }, [activeTarget]);

    return {
        highlightedId: activeTarget?.id ?? null,
        isNotificationNavigation: incomingId != null,
    };
}
