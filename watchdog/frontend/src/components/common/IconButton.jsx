import React from 'react';

export default function IconButton({
    children,
    label,
    variant = 'default',
    indicator = false,
    className = '',
    type = 'button',
    ...props
}) {
    return (
        <button
            {...props}
            type={type}
            title={label}
            aria-label={label}
            className={`wd-icon-button wd-icon-button--${variant} ${className}`.trim()}
        >
            <span className="wd-icon-button-symbol" aria-hidden="true">
                {children}
                {indicator && (
                    <span className="wd-icon-button-indicator" />
                )}
            </span>
        </button>
    );
}
