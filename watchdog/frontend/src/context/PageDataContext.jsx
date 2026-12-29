import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageDataContext } from './pageData.context.js';
import { useLocation } from 'react-router-dom';
import { getSubscriptions } from '../api/subscriptions.api.js';
import { listProducts } from '../api/products.api.js';

/*
 * Keeps the last data of each page while signed in, so moving between pages
 * shows it at once instead of a loading state. Pages still refresh it quietly.
 */
export const toSubscriptionsData = (response) => ({
    subscriptions: response?.data?.subscriptions || [],
    summary: response?.meta?.summary || null
});

export const toProductsData = (response) => response?.data?.products || [];

const PREFETCHED_PAGES = [
    { key: 'subscriptions', load: getSubscriptions, toData: toSubscriptionsData },
    { key: 'products', load: listProducts, toData: toProductsData }
];

export function PageDataProvider({ children }) {
    const { pathname } = useLocation();
    const firstPathRef = useRef(pathname);
    const dataRef = useRef(new Map());

    const [exchangeRateUsdToIls, setExchangeRateUsdToIls] = useState(null);

    const read = useCallback(
        (key) => dataRef.current.get(key),
        []
    );

    const write = useCallback((key, data) => {
        dataRef.current.set(key, data);

        if (key === 'subscriptions') {
            const rate = Number(data?.summary?.exchangeRateUsdToIls);

            if (Number.isFinite(rate) && rate > 0) {
                setExchangeRateUsdToIls(rate);
            }
        }
    }, []);

    // Prepare the pages that were not opened yet
    useEffect(() => {
        PREFETCHED_PAGES
            .filter(({ key }) => firstPathRef.current !== `/${key}`)
            .forEach(async ({ key, load, toData }) => {
                try {
                    const data = toData(await load());
                    // The page itself may have loaded newer data meanwhile
                    if (!dataRef.current.has(key)) write(key, data);
                } catch {
                    // The page loads and reports its own errors when opened.
                }
            });
    }, [write]);

    const isFirstPage = pathname === firstPathRef.current;
    const value = useMemo(() => ({
        read,
        write,
        exchangeRateUsdToIls,
        // Only the page the visit started on may show a loading state
        isFirstPage
    }), [isFirstPage, read, write, exchangeRateUsdToIls]);

    return (
        <PageDataContext.Provider value={value}>
            {children}
        </PageDataContext.Provider>
    );
}

export { default } from './pageData.context.js';
