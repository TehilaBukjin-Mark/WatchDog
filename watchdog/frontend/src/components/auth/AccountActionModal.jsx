import React from 'react';
import { useTranslation } from 'react-i18next';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import Error from '../common/Error.jsx';
import FormDialogHeading from '../common/FormDialogHeading.jsx';
import '../../styles/confirm-dialog.css';

export default function AccountActionModal({
    isOpen,
    onClose,
    onSubmit,
    title,
    description,
    error,
    isPending = false,
    confirmLabel,
    pendingLabel,
    className = '',
    children,
}) {
    const { t } = useTranslation();

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            closeDisabled={isPending}
            closeLabel={t("profile.close", { defaultValue: "Close" })}
            title={title}
            header={<FormDialogHeading title={title} tone={error ? 'danger' : 'neutral'} />}
            size="sm"
            className={`form-dialog confirm-dialog ${className}`.trim()}
        >
            <form className="form-dialog-form form-dialog-form--single" onSubmit={onSubmit} noValidate>
                {description && (
                    <div className="confirm-dialog-text form-dialog-wide">
                        <p>{description}</p>
                    </div>
                )}

                {error && <Error message={error} />}

                {children}

                <div className="form-dialog-actions">
                    <Button variant="secondary" disabled={isPending} onClick={onClose}>
                        {t("profile.cancel", { defaultValue: "Cancel" })}
                    </Button>
                    <Button
                        type="submit"
                        className="form-dialog-submit form-dialog-submit--plain"
                        disabled={isPending}
                    >
                        {isPending ? pendingLabel : confirmLabel}
                    </Button>
                </div>
            </form>
        </Modal>
    );
}
