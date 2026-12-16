
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
    UserRound,
    Mail,
    LockKeyhole,
    ArrowRight,
    LoaderCircle,
    CircleAlert
} from 'lucide-react';

import detectiveDog from '../../assets/watchdog/detective-dog.png';
import AuthCard from '../../components/auth/AuthCard.jsx';
import AuthInput from '../../components/auth/AuthInput.jsx';
import useAuth from '../../hooks/useAuth.js';

import {
    getApiErrorMessage,
    isValidEmail,
    MIN_PASSWORD_LENGTH
} from '../../utils/auth.utils.js';

export default function RegisterPage() {
    const { register } = useAuth();
    const navigate = useNavigate();

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');
    const [errors, setErrors] = useState({});

    const handleNameChange = (event) => {
        const value = event.target.value;
        setName(value);
        setErrorMessage('');

        if (value.trim()) {
            setErrors((prev) => ({ ...prev, name: '' }));
        }
    };

    const handleEmailChange = (event) => {
        const value = event.target.value;
        setEmail(value);
        setErrorMessage('');

        if (isValidEmail(value)) {
            setErrors((prev) => ({ ...prev, email: '' }));
        }
    };

    const handlePasswordChange = (event) => {
        const value = event.target.value;
        setPassword(value);
        setErrorMessage('');

        setErrors((prev) => ({
            ...prev,
            password: value.length >= MIN_PASSWORD_LENGTH
                ? ''
                : prev.password,
            confirmPassword: confirmPassword
                ? value !== confirmPassword
                    ? 'Passwords do not match.'
                    : ''
                : prev.confirmPassword
        }));
    };

    const handleConfirmPasswordChange = (event) => {
        const value = event.target.value;
        setConfirmPassword(value);
        setErrorMessage('');

        if (value && value === password) {
            setErrors((prev) => ({
                ...prev,
                confirmPassword: ''
            }));
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (isSubmitting) return;

        setErrorMessage('');

        const nextErrors = {};

        if (!name.trim()) {
            nextErrors.name = 'Enter your full name.';
        }

        if (!isValidEmail(email)) {
            nextErrors.email = 'Enter a valid email address.';
        }

        if (password.length < MIN_PASSWORD_LENGTH) {
            nextErrors.password =
                `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
        }

        if (!confirmPassword) {
            nextErrors.confirmPassword = 'Confirm your password.';
        } else if (password !== confirmPassword) {
            nextErrors.confirmPassword = 'Passwords do not match.';
        }

        setErrors(nextErrors);

        if (Object.keys(nextErrors).length > 0) {
            return;
        }

        setIsSubmitting(true);

        try {
            await register({
                name: name.trim(),
                email: email.trim(),
                password
            });

            navigate('/profile', { replace: true });
        } catch (err) {
            setErrorMessage(
                getApiErrorMessage(
                    err,
                    'Registration failed. Please try again.'
                )
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AuthCard
            title="Meet your watchdog."
            subtitle="Let's get you started."
            mascot={detectiveDog}
        >
            <form
                className="watchdog-auth-form watchdog-register-form"
                onSubmit={handleSubmit}
                noValidate
                aria-busy={isSubmitting}
            >
                <AuthInput
                    id="register-name"
                    label="Full Name"
                    icon={UserRound}
                    placeholder="Full name"
                    value={name}
                    onChange={handleNameChange}
                    autoComplete="name"
                    disabled={isSubmitting}
                    error={errors.name}
                    required
                />

                <AuthInput
                    id="register-email"
                    label="Email"
                    icon={Mail}
                    type="email"
                    placeholder="Your email"
                    value={email}
                    onChange={handleEmailChange}
                    autoComplete="email"
                    disabled={isSubmitting}
                    error={errors.email}
                    required
                />

                <AuthInput
                    id="register-password"
                    label="Password"
                    icon={LockKeyhole}
                    type="password"
                    placeholder="Create password"
                    value={password}
                    onChange={handlePasswordChange}
                    autoComplete="new-password"
                    disabled={isSubmitting}
                    error={errors.password}
                    hint={`At least ${MIN_PASSWORD_LENGTH} characters`}
                    required
                />

                <AuthInput
                    id="register-confirm-password"
                    label="Confirm Password"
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
                    <div className="auth-form-error" role="alert">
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
                            Creating account...
                        </>
                    ) : (
                        <>
                            Create account
                            <ArrowRight
                                size={20}
                                aria-hidden="true"
                            />
                        </>
                    )}
                </button>
            </form>

            <div className="auth-footer">
                <span>Already have an account?</span>
                <Link to="/login">Sign In</Link>
            </div>
        </AuthCard>
    );
}
