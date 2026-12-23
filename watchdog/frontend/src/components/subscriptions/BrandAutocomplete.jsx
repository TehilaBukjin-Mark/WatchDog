
import React, { useId, useState } from 'react';
import { Input } from '../common/FormControls.jsx';
import useBrandSearch from '../../hooks/useBrandSearch.js';
import { getBrandLogoUrl } from '../../api/brandfetch.api.js';

export default function BrandAutocomplete({
    id,
    label,
    value,
    onChange,
    onSelect,
    disabled = false,
    ...inputProps
}) {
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

    const handleKeyDown = (event) => {
        if (event.key === 'Escape' && showDropdown) {
            event.preventDefault();
            event.stopPropagation();
            closeDropdown();
            return;
        }

        if (!showDropdown || !results.length) return;

        if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex((previous) =>
                (previous + 1) % results.length
            );
        }

        if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex((previous) =>
                previous <= 0
                    ? results.length - 1
                    : previous - 1
            );
        }

        if (
            event.key === 'Enter' &&
            results[activeIndex]
        ) {
            event.preventDefault();
            selectBrand(results[activeIndex]);
        }
    };

    return (
        <div className="brand-autocomplete">
            <Input
                {...inputProps}
                id={id}
                label={label}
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
                onFocus={() => setIsOpen(true)}
                onBlur={closeDropdown}
                onKeyDown={handleKeyDown}
            />

            {showDropdown && (
                <div className="brand-autocomplete-dropdown">
                    {isLoading && (
                        <div
                            className="brand-autocomplete-message"
                            role="status"
                        >
                            Searching brands...
                        </div>
                    )}

                    {error && (
                        <div
                            className="brand-autocomplete-message"
                            role="status"
                        >
                            Brand search is unavailable.
                            You can enter a custom name.
                        </div>
                    )}

                    {!isLoading && !error && !results.length && (
                        <div
                            className="brand-autocomplete-message"
                            role="status"
                        >
                            No matching brands found.
                        </div>
                    )}

                    <div id={listId} role="listbox" aria-label="Brands">
                        {results.map((brand, index) => (
                            <div
                                key={`${brand.domain}-${index}`}
                                id={`${listId}-${index}`}
                                role="option"
                                aria-selected={activeIndex === index}
                                className={
                                    `brand-autocomplete-option ${
                                        activeIndex === index
                                            ? 'is-active'
                                            : ''
                                    }`
                                }
                                onMouseEnter={() =>
                                    setActiveIndex(index)
                                }
                                onMouseDown={(event) =>
                                    event.preventDefault()
                                }
                                onClick={() => selectBrand(brand)}
                            >
                                <img
                                    src={getBrandLogoUrl(brand.domain)}
                                    alt=""
                                    className="brand-autocomplete-logo"
                                    onError={(event) => {
                                        event.currentTarget.style.visibility =
                                            'hidden';
                                    }}
                                />

                                <div className="brand-autocomplete-info">
                                    <strong>{brand.name}</strong>
                                    <span>{brand.domain}</span>
                                </div>
                            </div>
                        ))}
                    </div>

                    <button
                        type="button"
                        className="brand-autocomplete-custom"
                        onMouseDown={(event) =>
                            event.preventDefault()
                        }
                        onClick={closeDropdown}
                    >
                        Use "{value.trim()}" as a custom name
                    </button>
                </div>
            )}
        </div>
    );
}
