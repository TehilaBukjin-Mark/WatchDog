import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import '../../styles/dropdown-select.css';

// Space kept free for the navigation at the bottom of the screen
const BOTTOM_SPACE = 104;

/*
 * A select with a menu in the app's own design.
 * options: [{ value, label }]
 */
export default function DropdownSelect({
    label,
    value,
    options,
    onChange,
    icon: Icon,
    className = '',
}) {
    const id = useId();
    const rootRef = useRef(null);
    const menuRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(0);
    const [placement, setPlacement] = useState('');

    const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value));

    const open = () => {
        setActiveIndex(selectedIndex);
        setIsOpen(true);
    };

    const choose = (option) => {
        setIsOpen(false);
        if (option.value !== value) onChange(option.value);
    };

    useLayoutEffect(() => {
        if (!isOpen) return;

        const anchor = rootRef.current.getBoundingClientRect();
        const menu = menuRef.current.getBoundingClientRect();
        const spaceBelow = window.innerHeight - BOTTOM_SPACE - anchor.bottom;

        const isRTL = document.documentElement.dir === 'rtl';
        const overflowsRight = anchor.left + menu.width > window.innerWidth;
        const overflowsLeft = anchor.right - menu.width < 0;
        const alignRight = isRTL ? !overflowsLeft || overflowsRight : overflowsRight && !overflowsLeft;
        setPlacement([
            spaceBelow < menu.height && anchor.top > menu.height ? 'opens-up' : '',
            alignRight ? 'opens-left' : '',
        ].filter(Boolean).join(' '));
    }, [isOpen]);

    useEffect(() => {
        if (!isOpen) return;

        const closeOutside = (event) => {
            if (!rootRef.current?.contains(event.target)) setIsOpen(false);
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

        const lastIndex = options.length - 1;
        const nextIndex = {
            ArrowDown: Math.min(lastIndex, activeIndex + 1),
            ArrowUp: Math.max(0, activeIndex - 1),
            Home: 0,
            End: lastIndex,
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
                type="button"
                role="combobox"
                className="wd-select-trigger"
                aria-label={label}
                aria-haspopup="listbox"
                aria-expanded={isOpen}
                aria-controls={isOpen ? `${id}-menu` : undefined}
                aria-activedescendant={isOpen ? `${id}-${activeIndex}` : undefined}
                onClick={() => (isOpen ? setIsOpen(false) : open())}
                onKeyDown={handleKeyDown}
                onBlur={() => setIsOpen(false)}
            >
                {Icon && <Icon size={15} aria-hidden="true" />}
                <span>{options[selectedIndex].label}</span>
                <ChevronDown className="wd-select-arrow" size={14} aria-hidden="true" />
            </button>

            {isOpen && (
                <ul
                    ref={menuRef}
                    id={`${id}-menu`}
                    role="listbox"
                    aria-label={label}
                    className={`wd-select-menu ${placement}`.trim()}
                    // Keeps the focus on the button, so its keyboard handling continues
                    onMouseDown={(event) => event.preventDefault()}
                >
                    {options.map((option, index) => (
                        <li
                            key={option.value}
                            id={`${id}-${index}`}
                            role="option"
                            aria-selected={index === selectedIndex}
                            className={index === activeIndex ? 'is-active' : undefined}
                            // Not onMouseEnter: a menu that opens under a resting mouse
                            // would override the keyboard.
                            onMouseMove={(event) => {
                                if (event.movementX || event.movementY) setActiveIndex(index);
                            }}
                            onClick={() => choose(option)}
                        >
                            {option.label}
                            {index === selectedIndex && <Check size={15} aria-hidden="true" />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}
