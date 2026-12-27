import { useTranslation } from 'react-i18next';
import { Search } from 'lucide-react';
import DropdownSelect from '../common/DropdownSelect.jsx';

const STATUS_OPTIONS = [
    { key: 'ALL', label: 'All' },
    { key: 'ACTIVE', label: 'Active' },
    { key: 'EXPIRING_SOON', label: 'Expiring soon' },
    { key: 'EXPIRED', label: 'Expired' },
];

// Each value is "<sort field>:<direction>".
const SORT_OPTIONS = [
    { value: 'warrantyEndDate:asc', label: 'Ends soonest' },
    { value: 'warrantyEndDate:desc', label: 'Ends latest' },
    { value: 'purchaseDate:desc', label: 'Newest purchase' },
    { value: 'purchaseDate:asc', label: 'Oldest purchase' },
    { value: 'name:asc', label: 'Name A–Z' },
    { value: 'name:desc', label: 'Name Z–A' },
];

export default function ProductFilters(props) {
    const { t } = useTranslation();
    return <ProductFiltersView {...props} t={t} />;
}

export function ProductFiltersView({
    search,
    onSearchChange,
    status,
    onStatusChange,
    sortBy,
    onSortByChange,
    sortOrder,
    onSortOrderChange,
    t = (key, options) => options?.defaultValue ?? key,
}) {
    const handleSortChange = (value) => {
        const [field, direction] = value.split(':');
        onSortByChange(field);
        onSortOrderChange(direction);
    };

    return (
        <div className="wd-product-filters">
            <div
                className="wd-product-tabs"
                role="group"
                aria-label={t("products.filter", { defaultValue: "Filter products by warranty status" })}
            >
                {STATUS_OPTIONS.map((option) => (
                    <button
                        key={option.key}
                        type="button"
                        className={`wd-product-tab${
                            status === option.key ? ' is-active' : ''
                        }`}
                        aria-pressed={status === option.key}
                        onClick={() => onStatusChange(option.key)}
                    >
                        {t(`productStatus.${option.key}`, { defaultValue: option.label })}
                    </button>
                ))}
            </div>

            <div className="wd-product-filter-controls">
                <div className="wd-product-search">
                    <Search size={13} />

                    <input
                        type="search"
                        value={search}
                        onChange={(event) => onSearchChange(event.target.value)}
                        placeholder={t("products.search", { defaultValue: "Search products" })}
                        aria-label={t("products.search", { defaultValue: "Search products" })}
                    />
                </div>

                <DropdownSelect
                    className="wd-product-sort"
                    label={t("products.sort", { defaultValue: "Sort products" })}
                    value={`${sortBy}:${sortOrder}`}
                    options={SORT_OPTIONS.map((option) => ({ ...option, label: t(`productSort.${option.value.replace(":", "_")}`, { defaultValue: option.label }) }))}
                    onChange={handleSortChange}
                />
            </div>
        </div>
    );
}
