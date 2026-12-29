import { createContext, useContext } from 'react';

export const PageDataContext = createContext({
    read: () => undefined,
    write: () => {},
    exchangeRateUsdToIls: null,
    isFirstPage: true
});

export default function usePageData() {
    return useContext(PageDataContext);
}
