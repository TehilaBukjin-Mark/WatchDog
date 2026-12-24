import { useTranslation } from 'react-i18next';
import React from 'react';
import Modal from './Modal.jsx';
import Button from './Button.jsx';
import DogFace from './DogFace.jsx';
import { FormDialogTitle } from './FormDialog.jsx';
import '../../styles/confirm-dialog.css';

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

    const [firstWord, ...otherWords] = (title ?? '').split(' ');

    return (
        <Modal
            size="sm"
            className="form-dialog confirm-dialog"
            header={(
                <div className="confirm-dialog-heading">
                    <DogFace tone={confirmVariant === 'danger' ? 'danger' : 'success'} />
                    <FormDialogTitle action={firstWord} subject={otherWords.join(' ')} />
                </div>
            )}
            isOpen={isOpen}
            onClose={handleClose}
            title={title}
        >
            <div className="confirm-dialog-text">{children}</div>

            <div className="form-dialog-actions">
                <Button
                    variant="secondary"
                    disabled={isPending}
                    onClick={handleClose}
                >
                    {cancelLabel ?? t("common.cancel", { defaultValue: "Cancel" })}
                </Button>

                <Button
                    variant={confirmVariant}
                    disabled={isPending}
                    onClick={onConfirm}
                >
                    {isPending ? (pendingLabel ?? t("common.processing", { defaultValue: "Processing..." })) : (confirmLabel ?? t("common.confirm", { defaultValue: "Confirm" }))}
                </Button>
            </div>
        </Modal>
    );
}
