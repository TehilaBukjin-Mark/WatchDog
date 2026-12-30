import { localizeMessage } from '../../i18n/messages.js';
import AuthRecoveryLayout from '../../components/auth/AuthRecoveryLayout.jsx';
import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Field } from '../../components/common/FormDialog.jsx';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import * as authApi from '../../api/auth.api.js';
import { getApiErrorMessage, isValidEmail } from '../../utils/auth.utils.js';

export default function ForgotPasswordPage() {
    const { t } = useTranslation();
    const [email, setEmail] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const handleSubmit = async (event) => {
        event.preventDefault();
        setErrorMessage('');
        setSuccessMessage('');

        if (!isValidEmail(email)) {
            setErrorMessage('Please enter a valid email address.');
            return;
        }

        setIsSubmitting(true);
        try {
            const response = await authApi.forgotPassword({
                email: email.trim()
            });
            setSuccessMessage(
                response?.message ||
                'If this email exists in our system, a password reset link has been sent.'
            );
        } catch (err) {
            setErrorMessage(getApiErrorMessage(err, 'Could not process your request. Please try again.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AuthRecoveryLayout
            title={t("auth.forgotTitle", { defaultValue: "Forgot Password" })}
            subtitle={t("auth.forgotIntro", { defaultValue: "Enter your email address and we will send you a link to reset your password." })}
            tone={successMessage ? 'success' : errorMessage ? 'danger' : 'neutral'}
        >
            {errorMessage && <Error message={errorMessage} />}
            {successMessage && (
                <div className="status-banner status-banner--success" role="status">
                    {localizeMessage(successMessage, t)}
                </div>
            )}
            {isSubmitting && <Loading message="Sending reset link..." />}

            <form className="form-dialog-form form-dialog-form--single" onSubmit={handleSubmit} noValidate>
                <Field id="forgot-email" label={t("auth.email", { defaultValue: "Email" })}>
                    <input
                        id="forgot-email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        disabled={isSubmitting}
                        required
                    />
                </Field>

                <div className="form-dialog-actions">
                    <Link to="/login" className="button button--secondary">
                        {t("auth.backSignIn", { defaultValue: "Back to Sign In" })}
                    </Link>
                    <Button type="submit" className="form-dialog-submit form-dialog-submit--plain" disabled={isSubmitting}>
                        {isSubmitting ? t("auth.sending", { defaultValue: "Sending..." }) : t("auth.sendReset", { defaultValue: "Send Reset Link" })}
                    </Button>
                </div>
            </form>
        </AuthRecoveryLayout>
    );
}
