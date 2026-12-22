import React from 'react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';

export default function ConfirmationModal({
    isOpen,
    onClose,
    onConfirm,
    title,
    children,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    pendingLabel = 'Processing...',
    confirmVariant = 'danger',
    isPending = false
}) {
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
                    {cancelLabel}
                </Button>

                <Button
                    variant={confirmVariant}
                    disabled={isPending}
                    onClick={onConfirm}
                >
                    {isPending ? pendingLabel : confirmLabel}
                </Button>
            </div>
        </Modal>
    );
}
