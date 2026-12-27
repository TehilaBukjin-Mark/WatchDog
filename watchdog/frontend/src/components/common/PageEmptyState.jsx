import React from 'react';
import Button from './Button.jsx';

export default function PageEmptyState({ icon: Icon, title, action, children }) {
    return (
        <section className="wd-page-empty-state">
            {Icon && <Icon size={32} aria-hidden="true" />}
            <h3>{title}</h3>

            {action && (
                <Button
                    type="button"
                    className="wd-page-empty-action"
                    disabled={action.disabled}
                    onClick={action.onClick}
                >
                    {action.label}
                </Button>
            )}

            {children}
        </section>
    );
}
