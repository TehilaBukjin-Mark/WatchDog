import { useTranslation } from 'react-i18next';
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
    const { t } = useTranslation();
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
                getApiErrorMessage(err, 'Google authentication failed. Please try again.', { INVALID_GOOGLE_CREDENTIAL: t('messages.googleFailure') })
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
                {isSubmitting && <Loading message={t("auth.signingIn")} />}

                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                    <Input
                        id="login-email"
                        label={t("auth.email", { defaultValue: "Email" })}
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        disabled={isSubmitting}
                        required
                    />

                    <Input
                        id="login-password"
                        label={t("auth.password", { defaultValue: "Password" })}
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="current-password"
                        disabled={isSubmitting}
                        required
                    />

                    <Button type="submit" disabled={isSubmitting} aria-label={isSubmitting ? t("auth.signingIn", { defaultValue: "Signing in..." }) : t("auth.signIn", { defaultValue: "Sign In" })}>
                        {isSubmitting ? t("auth.signingIn", { defaultValue: "Signing in..." }) : t("auth.signIn", { defaultValue: "Sign In" })}
                    </Button>
                </form>

                <div className="auth-links">
                    <Link to="/forgot-password">{t("auth.forgot", { defaultValue: "Forgot password?" })}</Link>
                    <span>
                        {t("auth.noAccount", { defaultValue: "Don't have an account?" })}{' '}<Link to="/register">{t("auth.register", { defaultValue: "Register" })}</Link>
                    </span>
                </div>
            </AuthLayout>
    );
}
