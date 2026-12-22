import React from 'react';

export default function Toggle({
    checked,
    onChange,
    disabled = false,
    label
}) {
    return (
        <label className="wd-toggle">
            <input
                type="checkbox"
                role="switch"
                aria-label={label}
                checked={checked}
                disabled={disabled}
                onChange={e => onChange?.(e.target.checked)}
            />

            <span
                className="wd-toggle-track"
                aria-hidden="true"
            />
        </label>
    );
}