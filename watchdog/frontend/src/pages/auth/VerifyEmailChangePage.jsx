import { localizeMessage } from '../../i18n/messages.js';
import LanguageSwitcher from '../../components/common/LanguageSwitcher.jsx';
import ThemeToggle from '../../components/common/ThemeToggle.jsx';
import { useTranslation } from 'react-i18next';
import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import useAuth from '../../hooks/useAuth.js';
import * as userApi from '../../api/user.api.js';
import { getApiErrorMessage } from '../../utils/auth.utils.js';

export default function VerifyEmailChangePage() {
    const { t } = useTranslation();
    const [searchParams] = useSearchParams();
    const { isAuthenticated, refreshUser } = useAuth();

    // read verification token from url query only; never display or persist it
    const token = (searchParams.get('token') || '').trim();

    // guard against duplicate verification calls in react strict mode
    const hasRequestedRef = useRef(false);

    const [status, setStatus] = useState(token ? 'loading' : 'error');
    const [message, setMessage] = useState(
        token ? '' : 'Verification link is missing or invalid.'
    );
    const [verifiedEmail, setVerifiedEmail] = useState('');

    useEffect(() => {
        if (!token || hasRequestedRef.current) {
            return;
        }
        hasRequestedRef.current = true;

        const verify = async () => {
            try {
                const response = await userApi.verifyEmailChange({ token });
                const updatedEmail = response?.data?.email || '';

                setVerifiedEmail(updatedEmail);
                setMessage('Email verified and updated successfully.');
                setStatus('success');

                // Refresh the current account instead of assuming the token belongs to it.
                try {
                    await refreshUser();
                } catch {
                    // A profile refresh failure does not invalidate successful verification.
                }
            } catch (err) {
                setMessage(
                    getApiErrorMessage(err, 'Verification link is invalid or has expired.')
                );
                setStatus('error');
            }
        };

        verify();
    }, [token, refreshUser]);

    return (
        <main className="auth-page">
            <section className="auth-card">
                <div className="auth-language-row"><ThemeToggle /><LanguageSwitcher /></div>
                <h1>{t("auth.verification", { defaultValue: "Email Verification" })}</h1>

                {status === 'loading' && (
                    <Loading message="Verifying your new email address..." />
                )}

                {status === 'error' && <Error message={message} />}

                {status === 'success' && (
                    <div className="status-banner status-banner--success" role="status">
                        <p>{localizeMessage(message, t)}</p>
                        {verifiedEmail && (
                            <p>
                                {t("auth.emailNow", { defaultValue: "Your email is now" })}{' '}<strong><bdi>{verifiedEmail}</bdi></strong>.
                            </p>
                        )}
                    </div>
                )}

                <div className="auth-links">
                    {isAuthenticated ? (
                        <Link to="/profile">{t("auth.backProfile", { defaultValue: "Back to Profile" })}</Link>
                    ) : (
                        <Link to="/login">{t("auth.goSignIn", { defaultValue: "Go to Sign In" })}</Link>
                    )}
                </div>
            </section>
        </main>
    );
}