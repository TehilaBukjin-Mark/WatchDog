import { useTranslation } from 'react-i18next';
import React from 'react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';

export default function ConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
    title,
    children,
    confirmLabel,
    cancelLabel,
    pendingLabel,
    confirmVariant = 'danger',
    isPending = false
}) {
    const { t } = useTranslation();
    const handleClose = () => {
        if (!isPending) {
            onClose();
        }
    };

    return (
        <Modal size="sm"
            isOpen={isOpen}
            onClose={handleClose}
            title={title}
        >
            {children}

            <div className="confirmation-actions">
                <Button
                    variant="secondary"
                    disabled={isPending}
                    onClick={handleClose}
                >
                    {cancelLabel ?? t("common.cancel")}
                </Button>

                <Button
                    variant={confirmVariant}
                    disabled={isPending}
                    onClick={onConfirm}
                >
                    {isPending ? (pendingLabel ?? t("common.processing")) : (confirmLabel ?? t("common.confirm"))}
                </Button>
            </div>
        </Modal>
    );
}
