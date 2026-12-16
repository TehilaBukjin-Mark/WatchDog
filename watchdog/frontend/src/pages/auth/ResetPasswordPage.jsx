
import React, { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
    LockKeyhole,
    ArrowRight,
    ArrowLeft,
    LoaderCircle,
    CircleAlert,
    CircleCheck
} from 'lucide-react';

import keyDog from '../../assets/watchdog/key-dog.png';
import sadDog from '../../assets/watchdog/sad-dog.png';

import AuthCard from '../../components/auth/AuthCard.jsx';
import AuthInput from '../../components/auth/AuthInput.jsx';

import * as authApi from '../../api/auth.api.js';

import {
    getApiErrorMessage,
    MIN_PASSWORD_LENGTH
} from '../../utils/auth.utils.js';

export default function ResetPasswordPage() {
    const [searchParams] = useSearchParams();
    const resetToken = (searchParams.get('token') || '').trim();

    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errors, setErrors] = useState({});
    const [errorMessage, setErrorMessage] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const handlePasswordChange = (event) => {
        setNewPassword(event.target.value);
        setErrorMessage('');

        setErrors((prev) => ({
            ...prev,
            newPassword: '',
            confirmPassword: ''
        }));
    };

    const handleConfirmPasswordChange = (event) => {
        setConfirmPassword(event.target.value);
        setErrorMessage('');

        setErrors((prev) => ({
            ...prev,
            confirmPassword: ''
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (isSubmitting || !resetToken) return;

        setErrorMessage('');

        const nextErrors = {};

        if (newPassword.length < MIN_PASSWORD_LENGTH) {
            nextErrors.newPassword =
                `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
        }

        if (!confirmPassword) {
            nextErrors.confirmPassword =
                'Confirm your password.';
        } else if (newPassword !== confirmPassword) {
            nextErrors.confirmPassword =
                'Passwords do not match.';
        }

        setErrors(nextErrors);

        if (Object.keys(nextErrors).length > 0) {
            return;
        }

        setIsSubmitting(true);

        try {
            const response = await authApi.resetPassword({
                token: resetToken,
                newPassword
            });

            setSuccessMessage(
                response?.message ||
                'Password has been reset successfully.'
            );

            setNewPassword('');
            setConfirmPassword('');
        } catch (err) {
            setErrorMessage(
                getApiErrorMessage(
                    err,
                    'Could not reset password. Please request a new link.'
                )
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AuthCard
            title={
                successMessage
                    ? "You're all set!"
                    : !resetToken
                        ? "Something's missing."
                        : 'A fresh start.'
            }
            subtitle={
                successMessage
                    ? 'Your account is ready for you.'
                    : !resetToken
                        ? "Let's get you a new reset link."
                        : "Let's give your account a new key."
            }
            mascot={resetToken ? keyDog : sadDog}
        >
            {successMessage ? (
                <div className="auth-success-content">
                    <div
                        className="auth-success-message"
                        role="status"
                    >
                        <CircleCheck
                            size={24}
                            aria-hidden="true"
                        />
                        <p>{successMessage}</p>
                    </div>

                    <Link
                        to="/login"
                        className="auth-submit-button auth-button-link"
                    >
                        Sign In
                        <ArrowRight size={20} aria-hidden="true" />
                    </Link>
                </div>
            ) : !resetToken ? (
                <div className="auth-success-content">
                    <div
                        className="auth-form-error"
                        role="alert"
                    >
                        <CircleAlert
                            size={18}
                            aria-hidden="true"
                        />
                        <span>
                            This password reset link is invalid
                            or incomplete.
                        </span>
                    </div>

                    <Link
                        to="/forgot-password"
                        className="auth-submit-button auth-button-link"
                    >
                        Request a new link
                        <ArrowRight size={20} aria-hidden="true" />
                    </Link>
                </div>
            ) : (
                <form
                    className="watchdog-auth-form"
                    onSubmit={handleSubmit}
                    noValidate
                    aria-busy={isSubmitting}
                >
                    <AuthInput
                        id="reset-new-password"
                        label="New Password"
                        icon={LockKeyhole}
                        type="password"
                        placeholder="New password"
                        value={newPassword}
                        onChange={handlePasswordChange}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        error={errors.newPassword}
                        hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
                        required
                    />

                    <AuthInput
                        id="reset-confirm-password"
                        label="Confirm New Password"
                        icon={LockKeyhole}
                        type="password"
                        placeholder="Confirm password"
                        value={confirmPassword}
                        onChange={handleConfirmPasswordChange}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        error={errors.confirmPassword}
                        required
                    />

                    {errorMessage && (
                        <div
                            className="auth-form-error"
                            role="alert"
                        >
                            <CircleAlert
                                size={17}
                                aria-hidden="true"
                            />
                            <span>{errorMessage}</span>
                        </div>
                    )}

                    <button
                        type="submit"
                        className="auth-submit-button"
                        disabled={isSubmitting}
                    >
                        {isSubmitting ? (
                            <>
                                <LoaderCircle
                                    size={20}
                                    className="auth-spinner"
                                    aria-hidden="true"
                                />
                                Resetting password...
                            </>
                        ) : (
                            <>
                                Reset password
                                <ArrowRight
                                    size={20}
                                    aria-hidden="true"
                                />
                            </>
                        )}
                    </button>
                </form>
            )}

            {!successMessage && (
                <div className="auth-footer auth-reset-footer">
                    <Link
                        to="/login"
                        className="auth-back-link"
                    >
                        <ArrowLeft size={16} aria-hidden="true" />
                        Back to sign in
                    </Link>

                    {resetToken && (
                        <Link to="/forgot-password">
                            Request a new reset link
                        </Link>
                    )}
                </div>
            )}
        </AuthCard>
    );
}
