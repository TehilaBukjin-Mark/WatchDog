import React from 'react';

export default function SectionHeading({
    title,
    icon: Icon,
    count,
    className = '',
}) {
    return (
        <div className={`wd-section-heading ${className}`.trim()}>
            {Icon && <Icon aria-hidden="true" />}

            <h2>{title}</h2>

            {count != null && (
                <span className="wd-section-heading-count">
                    {count}
                </span>
            )}
        </div>
    );
}
