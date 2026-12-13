import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Input } from '../../components/common/FormControls.jsx';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import * as authApi from '../../api/auth.api.js';
import { getApiErrorMessage, isValidEmail } from '../../utils/auth.utils.js';

export default function ForgotPasswordPage() {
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
        <main className="auth-page">
            <section className="auth-card">
                <h1>Forgot Password</h1>
                <p className="auth-subtitle">
                    Enter your email address and we will send you a link to reset your password.
                </p>

                {errorMessage && <Error message={errorMessage} />}
                {successMessage && (
                    <div className="status-banner status-banner--success" role="status">
                        {successMessage}
                    </div>
                )}
                {isSubmitting && <Loading message="Sending reset link..." />}

                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                    <Input
                        id="forgot-email"
                        label="Email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        disabled={isSubmitting}
                        required
                    />

                    <Button type="submit" disabled={isSubmitting}>
                        {isSubmitting ? 'Sending...' : 'Send Reset Link'}
                    </Button>
                </form>

                <div className="auth-links">
                    <Link to="/login">Back to Sign In</Link>
                </div>
            </section>
        </main>
    );
}