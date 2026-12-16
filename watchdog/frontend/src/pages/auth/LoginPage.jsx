
import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
    Mail,
    LockKeyhole,
    Eye,
    EyeOff,
    ArrowRight,
    LoaderCircle,
    CircleAlert
} from 'lucide-react';

import detectiveDog from '../../assets/watchdog/detective-dog.png';
import AuthCard from '../../components/auth/AuthCard.jsx';
import useAuth from '../../hooks/useAuth.js';
import {
    getApiErrorMessage,
    isValidEmail
} from '../../utils/auth.utils.js';

export default function LoginPage() {
    const { login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const [emailError, setEmailError] = useState('');
    const [passwordError, setPasswordError] = useState('');
    const [errorMessage, setErrorMessage] = useState('');

    const redirectTo = location.state?.from?.pathname || '/profile';

    const handleEmailChange = (event) => {
        const value = event.target.value;
        setEmail(value);
        setErrorMessage('');

        if (emailError && isValidEmail(value.trim())) {
            setEmailError('');
        }
    };

    const handlePasswordChange = (event) => {
        const value = event.target.value;
        setPassword(value);
        setErrorMessage('');

        if (passwordError && value) {
            setPasswordError('');
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        if (isSubmitting) return;

        setErrorMessage('');

        const nextEmailError = !isValidEmail(email.trim())
            ? 'Enter a valid email address.'
            : '';

        const nextPasswordError = !password
            ? 'Enter your password.'
            : '';

        setEmailError(nextEmailError);
        setPasswordError(nextPasswordError);

        if (nextEmailError || nextPasswordError) {
            return;
        }

        setIsSubmitting(true);

        try {
            await login({
                email: email.trim(),
                password
            });

            navigate(redirectTo, { replace: true });
        } catch (err) {
            setPassword('');
            setShowPassword(false);

            setErrorMessage(
                getApiErrorMessage(
                    err,
                    'Unable to sign in. Please check your credentials.'
                )
            );
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AuthCard
            title="Hello again."
            subtitle="Your little watchdog is on duty."
            mascot={detectiveDog}
        >
            <form
                className="watchdog-auth-form"
                onSubmit={handleSubmit}
                noValidate
                aria-busy={isSubmitting}
            >
                <div className="auth-field">
                    <div
                        className={`auth-input-shell ${
                            emailError ? 'auth-input-invalid' : ''
                        }`}
                    >
                        <Mail
                            className="auth-input-icon"
                            size={20}
                            aria-hidden="true"
                        />

                        <input
                            id="login-email"
                            type="email"
                            aria-label="Email"
                            placeholder="Your email"
                            value={email}
                            onChange={handleEmailChange}
                            autoComplete="email"
                            disabled={isSubmitting}
                            aria-invalid={Boolean(emailError)}
                            aria-describedby={
                                emailError ? 'login-email-error' : undefined
                            }
                            required
                        />

                        {emailError && (
                            <CircleAlert
                                className="auth-error-icon"
                                size={18}
                                aria-hidden="true"
                            />
                        )}
                    </div>

                    {emailError && (
                        <p
                            id="login-email-error"
                            className="auth-field-error"
                            role="alert"
                        >
                            {emailError}
                        </p>
                    )}
                </div>

                <div className="auth-field">
                    <div
                        className={`auth-input-shell ${
                            passwordError ? 'auth-input-invalid' : ''
                        }`}
                    >
                        <LockKeyhole
                            className="auth-input-icon"
                            size={20}
                            aria-hidden="true"
                        />

                        <input
                            id="login-password"
                            type={showPassword ? 'text' : 'password'}
                            aria-label="Password"
                            placeholder="Your password"
                            value={password}
                            onChange={handlePasswordChange}
                            autoComplete="current-password"
                            disabled={isSubmitting}
                            aria-invalid={Boolean(passwordError)}
                            aria-describedby={
                                passwordError
                                    ? 'login-password-error'
                                    : undefined
                            }
                            required
                        />

                        <button
                            type="button"
                            className="auth-password-toggle"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={
                                showPassword
                                    ? 'Hide password'
                                    : 'Show password'
                            }
                            disabled={isSubmitting}
                        >
                            {showPassword
                                ? <EyeOff size={19} />
                                : <Eye size={19} />
                            }
                        </button>
                    </div>

                    {passwordError && (
                        <p
                            id="login-password-error"
                            className="auth-field-error"
                            role="alert"
                        >
                            {passwordError}
                        </p>
                    )}
                </div>

                <Link
                    to="/forgot-password"
                    className="auth-forgot-link"
                >
                    Forgot password?
                </Link>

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
                            Signing in...
                        </>
                    ) : (
                        <>
                            Sign In
                            <ArrowRight size={20} aria-hidden="true" />
                        </>
                    )}
                </button>
            </form>

            <div className="auth-footer">
                <span>Don't have an account?</span>
                <Link to="/register">Sign Up</Link>
            </div>
        </AuthCard>
    );
}
