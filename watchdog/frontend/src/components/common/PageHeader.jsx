import React from 'react';

export default function PageHeader({ title, subtitle, actions, children }) {
    return (
        <div className="page-header">
            <div className="page-header-text">
                {title && <h2 className="page-header-title">{title}</h2>}
                {subtitle && <p className="page-header-subtitle">{subtitle}</p>}
            </div>
            {(actions || children) && (
                <div className="page-header-actions">
                    {actions || children}
                </div>
            )}
        </div>
    );
}