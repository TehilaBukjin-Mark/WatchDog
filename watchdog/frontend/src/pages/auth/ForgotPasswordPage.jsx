
import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
    Mail,
    MailCheck,
    ArrowRight,
    ArrowLeft,
    LoaderCircle,
    CircleAlert
} from 'lucide-react';

import sadDog from '../../assets/watchdog/sad-dog.png';
import AuthCard from '../../components/auth/AuthCard.jsx';
import AuthInput from '../../components/auth/AuthInput.jsx';

import * as authApi from '../../api/auth.api.js';
import {
    getApiErrorMessage,
    isValidEmail
} from '../../utils/auth.utils.js';

export default function ForgotPasswordPage() {
    const [email, setEmail] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [errorMessage, setErrorMessage] = useState('');
    const [successMessage, setSuccessMessage] = useState('');

    const handleEmailChange = (event) => {
        const value = event.target.value;

        setEmail(value);
        setErrorMessage('');

        if (isValidEmail(value)) {
            setEmailError('');
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (isSubmitting) return;

        setErrorMessage('');
        setSuccessMessage('');
        setEmailError('');

        if (!isValidEmail(email)) {
            setEmailError('Enter a valid email address.');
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
            setErrorMessage(
                getApiErrorMessage(
                    err,
                    'Could not process your request. Please try again.'
                )
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleTryAnotherEmail = () => {
        setEmail('');
        setEmailError('');
        setErrorMessage('');
        setSuccessMessage('');
    };

    return (
        <AuthCard
            title={
                successMessage
                    ? 'Check your inbox.'
                    : 'Lost your password?'
            }
            subtitle={
                successMessage
                    ? "You're one step closer to getting back in."
                    : "Enter your email and we'll help you get back in."
            }
            mascot={successMessage ? undefined : sadDog}
        >
            {successMessage ? (
                <div className="auth-success-content">
                    <div
                        className="auth-success-message"
                        role="status"
                    >
                        <MailCheck
                            size={24}
                            aria-hidden="true"
                        />

                        <p>{successMessage}</p>
                    </div>

                    <Link
                        to="/login"
                        className="auth-submit-button auth-button-link"
                    >
                        Back to sign in
                        <ArrowRight
                            size={20}
                            aria-hidden="true"
                        />
                    </Link>

                    <button
                        type="button"
                        className="auth-text-button"
                        onClick={handleTryAnotherEmail}
                    >
                        Try another email
                    </button>
                </div>
            ) : (
                <>
                    <form
                        className="watchdog-auth-form"
                        onSubmit={handleSubmit}
                        noValidate
                        aria-busy={isSubmitting}
                    >
                        <AuthInput
                            id="forgot-email"
                            label="Email"
                            icon={Mail}
                            type="email"
                            placeholder="Your email"
                            value={email}
                            onChange={handleEmailChange}
                            autoComplete="email"
                            disabled={isSubmitting}
                            error={emailError}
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
                                    Sending reset link...
                                </>
                            ) : (
                                <>
                                    Send reset link
                                    <ArrowRight
                                        size={20}
                                        aria-hidden="true"
                                    />
                                </>
                            )}
                        </button>
                    </form>

                    <div className="auth-footer">
                        <Link
                            to="/login"
                            className="auth-back-link"
                        >
                            <ArrowLeft
                                size={16}
                                aria-hidden="true"
                            />
                            Back to sign in
                        </Link>
                    </div>
                </>
            )}
        </AuthCard>
    );
}
