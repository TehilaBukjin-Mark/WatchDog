
import { useEffect, useState } from 'react';
import {
    isBrandfetchEnabled,
    searchBrands
} from '../api/brandfetch.api.js';

const DEBOUNCE_MS = 400;
const MIN_QUERY_LENGTH = 2;

export default function useBrandSearch(query, enabled = true) {
    const searchTerm = typeof query === 'string'
        ? query.trim()
        : '';

    const canSearch =
        enabled &&
        isBrandfetchEnabled &&
        searchTerm.length >= MIN_QUERY_LENGTH;

    const [state, setState] = useState({
        query: '',
        results: [],
        isLoading: false,
        error: null
    });

    useEffect(() => {
        if (!canSearch) {
            setState({
                query: '',
                results: [],
                isLoading: false,
                error: null
            });

            return;
        }

        const controller = new AbortController();
        let active = true;

        setState({
            query: searchTerm,
            results: [],
            isLoading: true,
            error: null
        });

        const timeoutId = setTimeout(async () => {
            try {
                const results = await searchBrands(searchTerm, {
                    signal: controller.signal
                });

                if (!active) return;

                setState({
                    query: searchTerm,
                    results,
                    isLoading: false,
                    error: null
                });
            } catch (error) {
                if (!active || error?.name === 'AbortError') return;

                setState({
                    query: searchTerm,
                    results: [],
                    isLoading: false,
                    error: 'Brand search is temporarily unavailable'
                });
            }
        }, DEBOUNCE_MS);

        return () => {
            active = false;
            clearTimeout(timeoutId);
            controller.abort();
        };
    }, [searchTerm, canSearch]);

    const isCurrentQuery =
        canSearch && state.query === searchTerm;

    return {
        results: isCurrentQuery ? state.results : [],
        isLoading: canSearch &&
            (!isCurrentQuery || state.isLoading),
        error: isCurrentQuery ? state.error : null,
        isAvailable: isBrandfetchEnabled
    };
}
