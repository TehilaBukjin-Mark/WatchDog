import React from 'react';

const VARIANT_CLASSES = {
    info: 'badge badge--info',
    success: 'badge badge--success',
    active: 'badge badge--success',
    warning: 'badge badge--warning',
    expiringSoon: 'badge badge--warning',
    trial: 'badge badge--warning',
    introductory: 'badge badge--info',
    danger: 'badge badge--danger',
    expired: 'badge badge--danger',
    canceled: 'badge badge--neutral',
    neutral: 'badge badge--neutral',
};

export default function StatusBadge({ label, children, status, variant, className = '' }) {
    const key = variant || status || 'neutral';
    const resolvedClass = VARIANT_CLASSES[key] || VARIANT_CLASSES.neutral;

    return (
        <span className={`${resolvedClass} ${className}`.trim()}>
            {label ?? children}
        </span>
    );
}