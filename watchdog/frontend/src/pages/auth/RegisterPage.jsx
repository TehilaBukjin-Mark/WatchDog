import { useTranslation } from 'react-i18next';
import AuthLayout from '../../components/auth/AuthLayout.jsx';
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Input } from '../../components/common/FormControls.jsx';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import useAuth from '../../hooks/useAuth.js';
import {
    getApiErrorMessage,
    isValidEmail,
    isValidName,
    MIN_NAME_LENGTH,
    MAX_NAME_LENGTH,
    MIN_PASSWORD_LENGTH
} from '../../utils/auth.utils.js';

export default function RegisterPage() {
    const { t } = useTranslation();
    const { register } = useAuth();
    const navigate = useNavigate();

    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    const handleSubmit = async (event) => {
        event.preventDefault();
        setErrorMessage('');

        if (!isValidName(name)) {
            setErrorMessage(
                `Full name must contain between ${MIN_NAME_LENGTH} and ${MAX_NAME_LENGTH} characters.`
            );
            return;
        }
        if (!isValidEmail(email)) {
            setErrorMessage('Please enter a valid email address.');
            return;
        }
        if (password.length < MIN_PASSWORD_LENGTH) {
            setErrorMessage(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
            return;
        }
        if (password !== confirmPassword) {
            setErrorMessage('Passwords do not match.');
            return;
        }

        setIsSubmitting(true);
        try {
            await register({
                name: name.trim(),
                email: email.trim(),
                password
            });
            // redirect only after server confirms account creation
            navigate('/subscriptions', { replace: true });
        } catch (err) {
            setErrorMessage(getApiErrorMessage(err, 'Registration failed. Please try again.'));
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AuthLayout mode="register">


                {errorMessage && <Error message={errorMessage} />}
                {isSubmitting && <Loading message="Creating account..." />}

                <form className="auth-form" onSubmit={handleSubmit} noValidate>
                    <Input
                        id="register-name"
                        label={t("auth.fullName", { defaultValue: "Full Name" })}
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="name"
                        disabled={isSubmitting}
                        required
                    />

                    <Input
                        id="register-email"
                        label={t("auth.email", { defaultValue: "Email" })}
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        disabled={isSubmitting}
                        required
                    />

                    <Input
                        id="register-password"
                        label={t("auth.password", { defaultValue: "Password" })}
                        type="password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        required
                    />

                    <Input
                        id="register-confirm-password"
                        label={t("auth.confirmPassword", { defaultValue: "Confirm Password" })}
                        type="password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        autoComplete="new-password"
                        disabled={isSubmitting}
                        required
                    />

                    <Button type="submit" disabled={isSubmitting} aria-label={isSubmitting ? t("auth.creating", { defaultValue: "Creating account..." }) : t("auth.register", { defaultValue: "Register" })}>
                        {isSubmitting ? t("auth.creating", { defaultValue: "Creating account..." }) : t("auth.register", { defaultValue: "Register" })}
                    </Button>
                </form>

                <div className="auth-links">
                    <span>
                        {t("auth.hasAccount", { defaultValue: "Already have an account?" })}{' '}<Link to="/login">{t("auth.signIn", { defaultValue: "Sign In" })}</Link>
                    </span>
                </div>
            </AuthLayout>
    );
}