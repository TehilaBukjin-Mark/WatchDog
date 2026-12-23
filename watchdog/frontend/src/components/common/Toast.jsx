import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import React, { useEffect } from 'react';

export default function Toast({ message, type = 'success', onClose, duration = 4000 }) {
    const { t } = useTranslation();
    useEffect(() => {
        if (!message || !onClose) return;
        const timer = setTimeout(onClose, duration);
        return () => clearTimeout(timer);
    }, [message, onClose, duration]);

    if (!message) return null;

    return (
        <div className={`toast toast--${type}`} role="status" aria-live="polite">
            <span>{localizeMessage(message, t)}</span>
            {onClose && (
                <button type="button" className="toast-close" onClick={onClose} aria-label={t("feedback.dismiss", { defaultValue: "Dismiss message" })}>
                    ×
                </button>
            )}
        </div>
    );
}