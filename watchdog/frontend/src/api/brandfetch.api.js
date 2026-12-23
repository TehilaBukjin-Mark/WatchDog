
const CLIENT_ID = import.meta.env.VITE_BRANDFETCH_CLIENT_ID?.trim();

const SEARCH_URL = 'https://api.brandfetch.io/v2/search';
const LOGO_URL = 'https://cdn.brandfetch.io/domain';
const ICON_PREFIX = 'brandfetch:';

export const isBrandfetchEnabled = Boolean(CLIENT_ID);

const normalizeDomain = (domain) => {
    if (typeof domain !== 'string') return null;

    const normalized = domain.trim().toLowerCase();

    const validDomain =
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

    return normalized.length <= 253 && validDomain.test(normalized)
        ? normalized
        : null;
};

export const createBrandIcon = (domain) => {
    const normalized = normalizeDomain(domain);

    return normalized ? `${ICON_PREFIX}${normalized}` : null;
};

export const getBrandDomain = (icon) => {
    if (typeof icon !== 'string' || !icon.startsWith(ICON_PREFIX)) {
        return null;
    }

    return normalizeDomain(icon.slice(ICON_PREFIX.length));
};

export const getBrandLogoUrl = (domain) => {
    const normalized = normalizeDomain(domain);

    if (!CLIENT_ID || !normalized) return null;

    return `${LOGO_URL}/${normalized}/w/128/h/128/fallback/404/icon?c=${encodeURIComponent(CLIENT_ID)}`;
};

export const searchBrands = async (query, { signal } = {}) => {
    const searchTerm = typeof query === 'string' ? query.trim() : '';

    if (!CLIENT_ID || searchTerm.length < 2) {
        return [];
    }

    const url = `${SEARCH_URL}/${encodeURIComponent(searchTerm)}?c=${encodeURIComponent(CLIENT_ID)}`;

    const response = await fetch(url, { signal });

    if (!response.ok) {
        throw new Error(
            `Brand search failed (${response.status})`
        );
    }

    const data = await response.json();

    if (!Array.isArray(data)) return [];

    return data
        .map((brand) => ({
            name: typeof brand?.name === 'string'
                ? brand.name.trim()
                : '',
            domain: normalizeDomain(brand?.domain)
        }))
        .filter((brand) => brand.name && brand.domain);
};
