import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
import useAuth from '../../hooks/useAuth.js';
import * as userApi from '../../api/user.api.js';
import { getApiErrorMessage } from '../../utils/auth.utils.js';

export default function VerifyEmailChangePage() {
    const [searchParams] = useSearchParams();
    const { isAuthenticated, updateUserState } = useAuth();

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
                setMessage(response?.message || 'Email verified and updated successfully.');
                setStatus('success');

                // keep auth context in sync when user is already logged in
                if (isAuthenticated && updatedEmail) {
                    updateUserState({ email: updatedEmail, pendingEmail: null });
                }
            } catch (err) {
                setMessage(
                    getApiErrorMessage(err, 'Verification link is invalid or has expired.')
                );
                setStatus('error');
            }
        };

        verify();
    }, [token, isAuthenticated, updateUserState]);

    return (
        <main className="auth-page">
            <section className="auth-card">
                <h1>Email Verification</h1>

                {status === 'loading' && (
                    <Loading message="Verifying your new email address..." />
                )}

                {status === 'error' && <Error message={message} />}

                {status === 'success' && (
                    <div className="status-banner status-banner--success" role="status">
                        <p>{message}</p>
                        {verifiedEmail && (
                            <p>
                                Your email is now <strong>{verifiedEmail}</strong>.
                            </p>
                        )}
                    </div>
                )}

                <div className="auth-links">
                    {isAuthenticated ? (
                        <Link to="/profile">Back to Profile</Link>
                    ) : (
                        <Link to="/login">Go to Sign In</Link>
                    )}
                </div>
            </section>
        </main>
    );
}