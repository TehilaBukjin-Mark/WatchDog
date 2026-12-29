import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';
import '../../styles/dropdown-select.css';

// Space kept free for the navigation at the bottom of the screen
const useIsomorphicLayoutEffect =
    typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const BOTTOM_SPACE = 104;
const EDGE = 12;
const GAP = 8;

/*
 * A select with a menu in the app's own design.
 * options: [{ value, label, disabled, lang }]
 * The menu is drawn above the page, so a scrolling dialog never cuts it.
 */
export default function DropdownSelect({
    id: triggerId,
    label,
    triggerLabel,
    value,
    options = [],
    onChange,
    icon: Icon,
    className = '',
    disabled = false,
    busy = false,
}) {
    const id = useId();
    const rootRef = useRef(null);
    const menuRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [position, setPosition] = useState(null);

    const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

    const open = () => {
        if (options.length === 0) return;
        setActiveIndex(selectedIndex);
        setIsOpen(true);
    };

    const choose = (option) => {
        if (!option || option.disabled) return;
        setIsOpen(false);
        if (option.value !== value) onChange(option.value);
    };

    const place = useCallback(() => {
        const menuElement = menuRef.current;
        if (!menuElement) return;

        const anchor = rootRef.current.getBoundingClientRect();
        const isInDialog = Boolean(rootRef.current.closest('[role="dialog"]'));
        const height = menuElement.scrollHeight + 2;
        const width = Math.max(menuElement.offsetWidth, anchor.width);
        const spaceBelow = window.innerHeight - anchor.bottom - GAP
            - (isInDialog ? EDGE : BOTTOM_SPACE);
        const spaceAbove = anchor.top - GAP - EDGE;
        const opensUp = spaceBelow < height && spaceAbove > spaceBelow;

        const isRTL = document.documentElement.dir === 'rtl';
        const left = isRTL ? anchor.right - width : anchor.left;
        setPosition({
            ...(opensUp
                ? { top: 'auto', bottom: window.innerHeight - anchor.top + GAP }
                : { top: anchor.bottom + GAP }),
            left: Math.max(EDGE, Math.min(left, window.innerWidth - width - EDGE)),
            minWidth: anchor.width,
            maxHeight: Math.max(120, opensUp ? spaceAbove : spaceBelow),
        });
    }, []);

    useIsomorphicLayoutEffect(() => {
        if (!isOpen) return;

        place();
        const followPage = (event) => {
            if (event.target !== menuRef.current) place();
        };
        window.addEventListener('scroll', followPage, true);
        window.addEventListener('resize', place);
        return () => {
            window.removeEventListener('scroll', followPage, true);
            window.removeEventListener('resize', place);
        };
    }, [isOpen, place]);

    // Keeps the marked option in view inside a long menu
    useIsomorphicLayoutEffect(() => {
        const menu = menuRef.current;
        const option = menu?.children[activeIndex];
        if (!isOpen || !option) return;
        if (option.offsetTop < menu.scrollTop) {
            menu.scrollTop = option.offsetTop;
        } else if (option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight) {
            menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight;
        }
    }, [isOpen, activeIndex, position?.maxHeight]);

    useEffect(() => {
        if (!isOpen) return;

        const closeOutside = (event) => {
            if (!rootRef.current?.contains(event.target) &&
                !menuRef.current?.contains(event.target)) setIsOpen(false);
        };
        document.addEventListener('pointerdown', closeOutside, true);
        return () => document.removeEventListener('pointerdown', closeOutside, true);
    }, [isOpen]);

    const handleKeyDown = (event) => {
        const { key } = event;

        if (!isOpen) {
            if (key === 'ArrowDown' || key === 'ArrowUp') {
                event.preventDefault();
                open();
            }
            return;
        }

        if (key === 'Tab') {
            setIsOpen(false);
            return;
        }

        const enabled = options.flatMap((option, index) => (option.disabled ? [] : [index]));
        const nextIndex = {
            ArrowDown: enabled.find((index) => index > activeIndex) ?? activeIndex,
            ArrowUp: enabled.findLast((index) => index < activeIndex) ?? activeIndex,
            Home: enabled[0],
            End: enabled.at(-1),
        }[key];

        if (nextIndex !== undefined) {
            event.preventDefault();
            setActiveIndex(nextIndex);
        } else if (key === 'Enter' || key === ' ') {
            event.preventDefault();
            choose(options[activeIndex]);
        } else if (key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            setIsOpen(false);
        }
    };

    return (
        <div ref={rootRef} className={`wd-select ${className}`.trim()}>
            <button
                id={triggerId}
                type="button"
                role="combobox"
                value={value}
                disabled={disabled || options.length === 0}
                aria-busy={busy || undefined}
                className="wd-select-trigger"
                aria-label={label}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls={isOpen ? `${id}-menu` : undefined}
                aria-activedescendant={isOpen ? `${id}-${activeIndex}` : undefined}
                onClick={(event) => {
                    // Safari does not focus a clicked button, and the keyboard needs it
                    event.currentTarget.focus({ preventScroll: true });
                    if (isOpen) setIsOpen(false);
                    else open();
                }}
                onKeyDown={handleKeyDown}
                onBlur={() => setIsOpen(false)}
            >
                {Icon && <Icon size={15} aria-hidden="true" />}
                <span lang={options[selectedIndex]?.lang}>{triggerLabel ?? options[selectedIndex]?.label ?? label}</span>
                <ChevronDown className="wd-select-arrow" size={14} aria-hidden="true" />
            </button>

            {isOpen && createPortal(
                <ul
                    ref={menuRef}
                    id={`${id}-menu`}
                    role="listbox"
                    aria-label={label}
                    className="wd-select-menu"
                    style={position ?? undefined}
                    // Keeps the focus on the button, so its keyboard handling continues
                    onMouseDown={(event) => event.preventDefault()}
                >
                    {options.map((option, index) => (
                        <li
                            key={option.value}
                            id={`${id}-${index}`}
                            role="option"
                            data-value={option.value}
                            lang={option.lang}
                            aria-selected={index === selectedIndex}
                            aria-disabled={option.disabled || undefined}
                            className={index === activeIndex ? 'is-active' : undefined}
                            // Not onMouseEnter: a menu that opens under a resting mouse
                            // would override the keyboard.
                            onMouseMove={(event) => {
                                if (!option.disabled && (event.movementX || event.movementY)) {
                                    setActiveIndex(index);
                                }
                            }}
                            onClick={() => choose(option)}
                        >
                            {option.label}
                            {index === selectedIndex && <Check size={15} aria-hidden="true" />}
                        </li>
                    ))}
                </ul>,
                document.body
            )}
        </div>
    );
}
