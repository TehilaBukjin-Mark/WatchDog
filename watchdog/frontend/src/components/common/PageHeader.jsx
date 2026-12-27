import React from 'react';

export default function PageHeader({
    title,
    subtitle,
    actions,
    children,
    illustration,
    illustrationAlt = '',
    className = '',
    as: Container = 'div',
    headingAs: Heading = 'h2',
}) {
    return (
        <Container className={`page-header ${illustration ? 'page-header--illustrated' : ''} ${className}`.trim()}>
            <div className="page-header-text">
                {title && <Heading className="page-header-title">{title}</Heading>}
                {subtitle && <p className="page-header-subtitle">{subtitle}</p>}
            </div>

            {illustration && (
                <img
                    className="page-header-illustration"
                    src={illustration}
                    alt={illustrationAlt}
                />
            )}

            {(actions || children) && (
                <div className="page-header-actions">
                    {actions || children}
                </div>
            )}
        </Container>
    );
}
