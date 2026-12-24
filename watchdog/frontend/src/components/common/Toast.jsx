import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import DogFace from './DogFace.jsx';
import '../../styles/toast.css';

export default function Toast({ message, type = 'success', onClose, duration = 4000 }) {
    useEffect(() => {
        if (!message || !onClose) return;
        const timer = setTimeout(onClose, duration);
        return () => clearTimeout(timer);
    }, [message, onClose, duration]);

    if (!message) return null;

    return (
        <div className={`toast toast--${type}`} role="status" aria-live="polite">
            <DogFace tone={type === 'error' ? 'danger' : 'success'} />
            <span className="toast-message">{message}</span>
            {onClose && (
                <button type="button" className="toast-close" onClick={onClose} aria-label="Dismiss message">
                    <X size={14} aria-hidden="true" />
                </button>
            )}
        </div>
    );
}
