import { useTranslation } from 'react-i18next';
import React, { useEffect } from 'react';
import { X, PawPrint } from 'lucide-react';

export default function Modal({
    isOpen,
    onClose,
    title,
    children,
    size = 'md',
    showPaw = false,
    className = '',
    header = null,
    closeLabel
}) {
    const { t } = useTranslation();
    useEffect(() => {
        if (!isOpen) return;

        const handleKeyDown = (event) => {
            if (event.key === 'Escape' && !event.defaultPrevented) {
                onClose?.();
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen, onClose]);

    if (!isOpen) return null;

    return (
        <div
            className="modal-overlay"
            onClick={(event) => {
                if (event.target === event.currentTarget) {
                    onClose?.();
                }
            }}
        >
            <div
                className={`modal modal--${size}${className ? ` ${className}` : ''}`}
                role="dialog"
                aria-modal="true"
                aria-label={title}
            >
                <div className="modal-header">
                    {header || (
                        <div className="modal-title">
                            {showPaw && (
                                <span className="modal-paw">
                                    <PawPrint size={16} />
                                </span>
                            )}
                            <h2>{title}</h2>
                        </div>
                    )}

                    <button
                        type="button"
                        className="modal-close"
                        aria-label={closeLabel ?? t("feedback.close", { defaultValue: "Close" })}
                        onClick={onClose}
                    >
                        <X size={18} />
                    </button>
                </div>

                <div className="modal-content">
                    {children}
                </div>
            </div>
        </div>
    );
}