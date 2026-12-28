import { useEffect, useMemo, useState } from 'react';

const DEFAULT_PAGE_SIZE = 10;

export default function usePagination(items, resetKey = '', highlightedIndex = -1, pageSize = DEFAULT_PAGE_SIZE) {
    const [state, setState] = useState({
        page: 1,
        resetKey,
    });

    const totalItems = items.length;
    const totalPages = Math.ceil(totalItems / pageSize);

    const regularPage = state.resetKey === resetKey
        ? Math.min(state.page, Math.max(1, totalPages))
        : 1;

    const currentPage = highlightedIndex >= 0 &&
        highlightedIndex < totalItems
        ? Math.floor(highlightedIndex / pageSize) + 1
        : regularPage;

    useEffect(() => {
        setState(previous => {
            if (
                previous.page === currentPage &&
                previous.resetKey === resetKey
            ) {
                return previous;
            }

            return { page: currentPage, resetKey };
        });
    }, [currentPage, resetKey]);

    const paginatedItems = useMemo(() => {
        const start = (currentPage - 1) * pageSize;

        return items.slice(start, start + pageSize);
    }, [items, currentPage, pageSize]);

    const goToPage = (page) => {
        if (
            Number.isInteger(page) &&
            page >= 1 &&
            page <= totalPages
        ) {
            setState({ page, resetKey });
        }
    };

    return {
        currentPage,
        totalPages,
        totalItems,
        pageSize,
        paginatedItems,
        goToPage,
    };
}