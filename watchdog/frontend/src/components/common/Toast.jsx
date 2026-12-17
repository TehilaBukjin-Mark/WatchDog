import React, { useEffect } from 'react';

export default function Toast({ message, type = 'success', onClose, duration = 4000 }) {
    useEffect(() => {
        if (!message || !onClose) return;
        const timer = setTimeout(onClose, duration);
        return () => clearTimeout(timer);
    }, [message, onClose, duration]);

    if (!message) return null;

    return (
        <div className={`toast toast--${type}`} role="status" aria-live="polite">
            <span>{message}</span>
            {onClose && (
                <button type="button" className="toast-close" onClick={onClose} aria-label="Dismiss message">
                    ×
                </button>
            )}
        </div>
    );
}