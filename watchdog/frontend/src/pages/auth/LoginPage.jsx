import AuthLayout from '../../components/auth/AuthLayout.jsx';
import React, { useState, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Input } from '../../components/common/FormControls.jsx';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import useAuth from '../../hooks/useAuth.js';
import { getApiErrorMessage, isValidEmail, getSafeRedirectPath } from '../../utils/auth.utils.js';

export default function LoginPage() {
    const { login, googleLogin } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    const redirectTo = getSafeRedirectPath(location.state?.from);

    const submissionLock = useRef(false);

    const handleGoogleSuccess = async (response) => {
        if (submissionLock.current) return;

        setErrorMessage('');

        if (!response?.credential) {
            setErrorMessage('Google authentication failed. Please try again.');
            return;
        }

        submissionLock.current = true;
        setIsSubmitting(true);

        try {
            await googleLogin(response.credential);
            navigate(redirectTo, { replace: true });
        } catch (err) {
            setErrorMessage(
                getApiErrorMessage(err, 'Google authentication failed. Please try again.')
            );
        } finally {
            submissionLock.current = false;
            setIsSubmitting(false);
        }
    };

    const handleGoogleError = () => {
        if (!submissionLock.current) {
            setErrorMessage('Google authentication failed. Please try again.');
        }
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (submissionLock.current) return;
        setErrorMessage('');

        // initial client-side validation before sending request
        if (!isValidEmail(email)) {
            setErrorMessage('Please enter a valid email address.');
            return;
        }
        if (!password) {
            setErrorMessage('Password is required.');
            return;
        }

        submissionLock.current = true;
        setIsSubmitting(true);
        try {
            await login({
                email: email.trim(),
                password
            });
            // navigate only after confirmed server response
            navigate(redirectTo, { replace: true });
        } catch (err) {
            setErrorMessage(getApiErrorMessage(err, 'Login failed. Please check your credentials.'));
        } finally {
            submissionLock.current = false;
            setIsSubmitting(false);
        }
    };

    return (
        <AuthLayout
            mode="login"
            onGoogleSuccess={handleGoogleSuccess}
            onGoogleError={handleGoogleError}
            isSubmitting={isSubmitting}
        >


                {errorMessage && <Error message={errorMessage} />}
                {isSubmitting && <Loading message="Signing in..." />}

                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                    <Input
                        id="login-email"
                        label="Email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        disabled={isSubmitting}
                        required
                    />

                    <Input
                        id="login-password"
                        label="Password"
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        required
                    />

                    <Button type="submit" disabled={isSubmitting} aria-label={isSubmitting ? 'Signing in...' : 'Sign In'}>
                        {isSubmitting ? 'Signing in...' : 'Sign In'}
                    </Button>
                </form>

                <div className="auth-links">
                    <Link to="/forgot-password">Forgot password?</Link>
                    <span>
                        Don&apos;t have an account? <Link to="/register">Register</Link>
                    </span>
                </div>
            </AuthLayout>
    );
}