import React from 'react';
import Button from './Button';

export default function Modal({
    isOpen,
    onClose,
    title,
    children
}) {
    if (!isOpen) {
        return null;
    }

    return (
        <div className="modal-overlay">
            <div
                className="modal"
                role="dialog"
                aria-modal="true"
                aria-label={title}
            >
                <div className="modal-header">
                    <h2>{title}</h2>

                    <Button
                        variant="secondary"
                        onClick={onClose}
                    >
                        Close
                    </Button>
                </div>

                <div className="modal-content">
                    {children}
                </div>
            </div>
        </div>
    );
}