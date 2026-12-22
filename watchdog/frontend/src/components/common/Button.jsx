import React from 'react';

export default function Button({
    children,
    type = 'button',
    variant = 'primary',
    disabled = false,
    className = '',
    ...props
}) {
    return (
        <button
            {...props}
            type={type}
            disabled={disabled}
            className={`button button--${variant} ${className}`.trim()}
        >
            {children}
        </button>
    );
}