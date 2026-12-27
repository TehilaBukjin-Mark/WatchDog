import React, { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { Field } from '../common/FormDialog.jsx';
import BrandLogo from './BrandLogo.jsx';
import useBrandSearch from '../../hooks/useBrandSearch.js';
import { getBrandDomain, getBrandLogoUrl } from '../../api/brandfetch.api.js';

export default function BrandAutocomplete({
    id,
    label,
    value,
    icon = null,
    category,
    onChange,
    onSelect,
    onRemoveLogo,
    disabled = false,
    ...inputProps
}) {
    const { t } = useTranslation();
    const listId = useId();
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);

    const {
        results,
        isLoading,
        error,
        isAvailable
    } = useBrandSearch(value, isOpen && !disabled);

    const showDropdown =
        isOpen &&
        !disabled &&
        isAvailable &&
        value.trim().length >= 2;

    // Older subscriptions may hold an icon that is not a Brandfetch brand.
    const hasLogo = Boolean(getBrandDomain(icon));

    const closeDropdown = () => {
        setIsOpen(false);
        setActiveIndex(-1);
    };

    const selectBrand = (brand) => {
        onSelect(brand);
        closeDropdown();
    };

    const handleChange = (event) => {
        onChange(event.target.value);
        setActiveIndex(-1);
        setIsOpen(true);
    };

    const moveTo = (index) => {
        setActiveIndex(index);
        document
            .getElementById(`${listId}-${index}`)
            ?.scrollIntoView({ block: 'nearest' });
    };

    const handleKeyDown = (event) => {
        if (event.key === 'Escape' && showDropdown) {
            // Close only the list; the dialog ignores a handled Escape.
            event.preventDefault();
            event.stopPropagation();
            closeDropdown();
            return;
        }

        if (event.key === 'ArrowDown' && !isOpen) {
            event.preventDefault();
            setIsOpen(true);
            return;
        }

        if (!showDropdown || !results.length) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            moveTo((activeIndex + 1) % results.length);
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            moveTo(activeIndex <= 0 ? results.length - 1 : activeIndex - 1);
        }

        if (event.key === 'Enter' && results[activeIndex]) {
            event.preventDefault();
            selectBrand(results[activeIndex]);
        }
    };

    return (
        <Field id={id} label={label}>
            {hasLogo && (
                <BrandLogo
                    icon={icon}
                    category={category}
                    size={22}
                    className="brand-autocomplete-selected"
                />
            )}

            <input
                {...inputProps}
                id={id}
                type="text"
                dir="auto"
                value={value}
                disabled={disabled}
                autoComplete="off"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={showDropdown}
                aria-controls={showDropdown ? listId : undefined}
                aria-activedescendant={
                    showDropdown && results[activeIndex]
                        ? `${listId}-${activeIndex}`
                        : undefined
                }
                onChange={handleChange}
                onClick={() => setIsOpen(true)}
                onBlur={closeDropdown}
                onKeyDown={handleKeyDown}
            />

            {hasLogo && (
                <button
                    type="button"
                    className="dialog-field-add"
                    aria-label={t("brandSearch.removeLogo")}
                    title={t("brandSearch.removeLogo")}
                    onClick={onRemoveLogo}
                    disabled={disabled}
                >
                    <X size={14} aria-hidden="true" />
                </button>
            )}

            {showDropdown && (
                // Keep focus in the field, so using the list does not close it.
                // tabIndex: browsers otherwise make a scrolling list a Tab stop.
                <div
                    tabIndex={-1}
                    className="brand-autocomplete-dropdown"
                    onMouseDown={(event) => event.preventDefault()}
                >
                    {isLoading && (
                        <div className="brand-autocomplete-message" role="status">
                            {t("brandSearch.searching")}
                        </div>
                    )}

                    {error && (
                        <div className="brand-autocomplete-message" role="status">
                            {t("brandSearch.unavailable")}
                        </div>
                    )}

                    {!isLoading && !error && !results.length && (
                        <div className="brand-autocomplete-message" role="status">
                            {t("brandSearch.noMatches")}
                        </div>
                    )}

                    <div id={listId} role="listbox" aria-label={t("brandSearch.brands")}>
                        {results.map((brand, index) => (
                            <div
                                key={`${brand.domain}-${index}`}
                                id={`${listId}-${index}`}
                                role="option"
                                aria-selected={activeIndex === index}
                                className={`brand-autocomplete-option ${activeIndex === index ? 'is-active' : ''}`.trim()}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => selectBrand(brand)}
                            >
                                <img
                                    src={getBrandLogoUrl(brand.domain)}
                                    alt=""
                                    className="brand-autocomplete-logo"
                                    onError={(event) => {
                                        event.currentTarget.style.visibility = 'hidden';
                                    }}
                                />

                                <div className="brand-autocomplete-info">
                                    <strong dir="auto">{brand.name}</strong>
                                    <span dir="ltr">{brand.domain}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* The typed text is already the name, so Tab skips this button. */}
                    <button
                        type="button"
                        tabIndex={-1}
                        className="brand-autocomplete-custom"
                        onClick={closeDropdown}
                    >
                        {t("brandSearch.customName", { name: value.trim() })}
                    </button>
                </div>
            )}
        </Field>
    );
}
