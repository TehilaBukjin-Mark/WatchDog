import React, { forwardRef } from 'react';

const IconButton = forwardRef(function IconButton({
    children,
    label,
    title = label,
    variant = 'default',
    size = 'md',
    indicator = false,
    className = '',
    type = 'button',
    ...props
}, ref) {
    const sizeClass = size === 'compact' || size === 'dense' ? ` wd-icon-button--size-${size}` : '';

    return (
        <button
            {...props}
            ref={ref}
            type={type}
            title={title}
            aria-label={label}
            className={`wd-icon-button wd-icon-button--${variant}${sizeClass} ${className}`.trim()}
        >
            <span className="wd-icon-button-symbol" aria-hidden="true">
                {children}
                {indicator && (
                    <span className="wd-icon-button-indicator" />
                )}
            </span>
        </button>
    );
});

export default IconButton;
