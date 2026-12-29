import { localizeMessage } from '../../i18n/messages.js';
import AuthRecoveryLayout from '../../components/auth/AuthRecoveryLayout.jsx';
import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import DialogPasswordField from '../../components/common/DialogPasswordField.jsx';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import * as authApi from '../../api/auth.api.js';
import { getApiErrorMessage, MIN_PASSWORD_LENGTH } from '../../utils/auth.utils.js';

export default function ResetPasswordPage() {
    const { t } = useTranslation();
    const [searchParams] = useSearchParams();
    // read reset token from url query only; never display or persist it in storage
    const resetToken = (searchParams.get('token') || '').trim();

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const handleSubmit = async (event) => {
        event.preventDefault();
        setErrorMessage('');
        setSuccessMessage('');

        if (!resetToken) {
            setErrorMessage('Reset link is missing or invalid. Please request a new one.');
            return;
        }
        if (newPassword.length < MIN_PASSWORD_LENGTH) {
            setErrorMessage(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
            return;
        }
        if (newPassword !== confirmPassword) {
            setErrorMessage('Passwords do not match.');
            return;
        }

        setIsSubmitting(true);
        try {
            const response = await authApi.resetPassword({
                token: resetToken,
                newPassword
            });
            setSuccessMessage(response?.message || 'Password has been reset successfully.');
            setNewPassword('');
            setConfirmPassword('');
        } catch (err) {
            setErrorMessage(getApiErrorMessage(err, 'Could not reset password. Please request a new link.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AuthRecoveryLayout
            title={t("auth.resetTitle", { defaultValue: "Reset Password" })}
            subtitle={t("auth.resetIntro", { defaultValue: "Choose a new password for your WatchDog account." })}
            tone={successMessage ? 'success' : !resetToken || errorMessage ? 'danger' : 'neutral'}
            links={(
                <>
                    <Link to="/login">{t("auth.goSignIn", { defaultValue: "Go to Sign In" })}</Link>
                    <Link to="/forgot-password">{t("auth.requestReset", { defaultValue: "Request a new reset link" })}</Link>
                </>
            )}
        >
            {!resetToken && (
                <Error message={t("auth.resetInvalid", { defaultValue: "This password reset link is invalid or incomplete. Please request a new reset email." })} />
            )}
            {errorMessage && <Error message={errorMessage} />}
            {successMessage && (
                <div className="status-banner status-banner--success" role="status">
                    {localizeMessage(successMessage, t)}
                </div>
            )}
            {isSubmitting && <Loading message="Resetting password..." />}

            {!successMessage && resetToken && (
                <form className="form-dialog-form form-dialog-form--single" onSubmit={handleSubmit} noValidate>
                    <DialogPasswordField
                        id="reset-new-password"
                        label={t("auth.newPassword", { defaultValue: "New Password" })}
                        value={newPassword}
                        onChange={setNewPassword}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                    />

                    <DialogPasswordField
                        id="reset-confirm-password"
                        label={t("auth.confirmNewPassword", { defaultValue: "Confirm New Password" })}
                        value={confirmPassword}
                        onChange={setConfirmPassword}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                    />

                    <div className="form-dialog-actions">
                        <Button type="submit" className="form-dialog-submit form-dialog-submit--plain" disabled={isSubmitting}>
                            {isSubmitting ? t("auth.updating", { defaultValue: "Updating..." }) : t("auth.resetTitle", { defaultValue: "Reset Password" })}
                        </Button>
                    </div>
                </form>
            )}
        </AuthRecoveryLayout>
    );
}
