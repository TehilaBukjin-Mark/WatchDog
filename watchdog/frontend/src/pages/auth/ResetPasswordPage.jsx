import { localizeMessage } from '../../i18n/messages.js';
import LanguageSwitcher from '../../components/common/LanguageSwitcher.jsx';
import ThemeToggle from '../../components/common/ThemeToggle.jsx';
import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Input } from '../../components/common/FormControls.jsx';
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
        <main className="auth-page">
            <section className="auth-card">
                <div className="auth-language-row"><ThemeToggle /><LanguageSwitcher /></div>
                <h1>{t("auth.resetTitle", { defaultValue: "Reset Password" })}</h1>
                <p className="auth-subtitle">{t("auth.resetIntro", { defaultValue: "Choose a new password for your WatchDog account." })}</p>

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
                    <form className="auth-form" onSubmit={handleSubmit} noValidate>
                        <Input
                            id="reset-new-password"
                            label={t("auth.newPassword", { defaultValue: "New Password" })}
                            type="password"
                            value={newPassword}
                            onChange={(e) => setNewPassword(e.target.value)}
                            autoComplete="new-password"
                            disabled={isSubmitting}
                            required
                        />

                        <Input
                            id="reset-confirm-password"
                            label={t("auth.confirmNewPassword", { defaultValue: "Confirm New Password" })}
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            autoComplete="new-password"
                            disabled={isSubmitting}
                            required
                        />

                        <Button type="submit" disabled={isSubmitting}>
                            {isSubmitting ? t("auth.updating", { defaultValue: "Updating..." }) : t("auth.resetTitle", { defaultValue: "Reset Password" })}
                        </Button>
                    </form>
                )}

                <div className="auth-links">
                    <Link to="/login">{t("auth.goSignIn", { defaultValue: "Go to Sign In" })}</Link>
                    <Link to="/forgot-password">{t("auth.requestReset", { defaultValue: "Request a new reset link" })}</Link>
                </div>
            </section>
        </main>
    );
}