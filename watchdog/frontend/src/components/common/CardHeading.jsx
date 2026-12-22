import React from 'react';

export default function CardHeading({
    title,
    description,
    action
}) {
    return (
        <div className="wd-card-heading">
            <div>
                <h2>{title}</h2>

                {description && (
                    <p>{description}</p>
                )}
            </div>

            {action && (
                <div className="wd-card-action">
                    {action}
                </div>
            )}
        </div>
    );
}