import { useTranslation } from 'react-i18next';
import React from 'react';
import AccountActionModal from '../auth/AccountActionModal.jsx';
import DialogPasswordField from '../common/DialogPasswordField.jsx';
import { MIN_PASSWORD_LENGTH } from '../../utils/auth.utils.js';

export default function ChangePasswordModal({
    isOpen,
    onClose,
    onSubmit,
    error,
    loading,
    currentPassword,
    onCurrentPasswordChange,
    newPassword,
    onNewPasswordChange,
    confirmPassword,
    onConfirmPasswordChange,
}) {
    const { t } = useTranslation();

    return (
        <AccountActionModal
            isOpen={isOpen}
            onClose={onClose}
            onSubmit={onSubmit}
            error={error}
            isPending={loading}
            className="password-dialog"
            title={t("profile.changePassword", { defaultValue: "Change password" })}
            description={t("profile.passwordLength", { defaultValue: "Use at least {{min}} characters.", min: MIN_PASSWORD_LENGTH })}
            confirmLabel={t("profile.updatePassword", { defaultValue: "Update password" })}
            pendingLabel={t("profile.updating", { defaultValue: "Updating..." })}
        >
            <DialogPasswordField
                id="current-password"
                label={t("profile.currentPassword", { defaultValue: "Current password" })}
                value={currentPassword}
                onChange={onCurrentPasswordChange}
                autoComplete="current-password"
                disabled={loading}
            />
            <DialogPasswordField
                id="new-password"
                label={t("profile.newPassword", { defaultValue: "New password" })}
                value={newPassword}
                onChange={onNewPasswordChange}
                autoComplete="new-password"
                disabled={loading}
            />
            <DialogPasswordField
                id="confirm-new-password"
                label={t("profile.repeatPassword", { defaultValue: "Repeat new password" })}
                value={confirmPassword}
                onChange={onConfirmPasswordChange}
                autoComplete="new-password"
                disabled={loading}
            />
        </AccountActionModal>
    );
}
