import React from 'react';

export default function Button({
    children,
    type = 'button',
    variant = 'primary',
    disabled = false,
    className = '',
    size = 'md',
    ...props
}) {
    return (
        <button
            {...props}
            type={type}
            disabled={disabled}
            className={`button button--${variant}${size === 'sm' ? ' button--size-sm' : ''} ${className}`.trim()}
        >
            {children}
        </button>
    );
}