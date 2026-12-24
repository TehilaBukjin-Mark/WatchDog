import React from 'react';
import { GoogleLogin } from '@react-oauth/google';
import { PawPrint } from 'lucide-react';
import Button from '../common/Button.jsx';
import detectiveDog from '../../assets/watchdog/detective-dog.png';
import '../../styles/auth-redesign.css';

function GoogleAuthButton({ onSuccess, onError, disabled }) {
    const isGoogleConfigured =
        Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim()) &&
        import.meta.env.VITE_USE_MOCK_API !== 'true';

    if (isGoogleConfigured) {
        return (
            <>
                <div
                    className="wd-google-live"
                    aria-busy={disabled}
                    inert={disabled ? '' : undefined}
                >
                    <GoogleLogin
                        onSuccess={onSuccess}
                        onError={onError}
                        theme="outline"
                        size="large"
                        text="continue_with"
                        shape="rectangular"
                        locale="en"
                    />
                </div>
                <div className="wd-auth-divider">
                    <span>or continue with email</span>
                </div>
            </>
        );
    }

    return (
        <>
            <Button type="button" variant="secondary" disabled>
                <span className="wd-google-content">
                    <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
                        <path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5h6.6c3.9-3.6 6.1-8.8 6.1-14.9z"/>
                        <path fill="#34A853" d="M24 44c5.5 0 10.1-1.8 13.5-4.6l-6.6-5c-1.8 1.2-4.1 1.9-6.9 1.9-5.3 0-9.8-3.6-11.4-8.4H5.8v5.2A20 20 0 0 0 24 44z"/>
                        <path fill="#FBBC05" d="M12.6 27.9a12 12 0 0 1 0-7.8v-5.2H5.8a20 20 0 0 0 0 18.2z"/>
                        <path fill="#EA4335" d="M24 11.7c3 0 5.7 1 7.8 3.1l5.8-5.8A19.2 19.2 0 0 0 24 4 20 20 0 0 0 5.8 14.9l6.8 5.2c1.6-4.8 6.1-8.4 11.4-8.4z"/>
                    </svg>
                    Continue with Google
                </span>
            </Button>
            <div className="wd-auth-divider">
                <span>or continue with email</span>
            </div>
        </>
    );
}

export default function AuthLayout({
    mode = 'login',
    children,
    onGoogleSuccess,
    onGoogleError,
    isSubmitting = false
}) {
    const isRegister = mode === 'register';

    return (
        <main className={`wd-auth-page wd-auth-page--${mode}`}>
            <div className="wd-auth-brand">
                <span className="wd-auth-brand-icon">
                    <PawPrint size={18} />
                </span>
                <span>WatchDog</span>
            </div>

            <div className="wd-auth-grid">
                <section className="wd-auth-intro">
                    <h2>
                        {isRegister ? 'Meet your' : 'Nothing'}
                        <span>
                            {isRegister ? 'watchdog.' : 'slips past.'}
                        </span>
                    </h2>
                    <p>
                        Every subscription, trial and warranty,
                        watched in one calm place.
                    </p>

                    <div className="wd-auth-preview" aria-hidden="true">
                        <div className="wd-auth-notice">
                            <span className="wd-notice-icon wd-notice-netflix">N</span>
                            <div>
                                <strong>Netflix charges tomorrow</strong>
                                <small>{'\u20AA'}18.30 - your share</small>
                            </div>
                        </div>

                        <div className="wd-auth-notice">
                            <span className="wd-notice-icon wd-notice-spotify">S</span>
                            <div>
                                <strong>Spotify trial ends tomorrow</strong>
                                <small>Then {'\u20AA'}23.90 per month</small>
                            </div>
                        </div>
                    </div>
                </section>

                <div className="wd-auth-panel">
                    <div className="wd-auth-mascot">
                        <img src={detectiveDog} alt="" />
                    </div>

                    <section className="wd-auth-card">
                        <header className="wd-auth-heading">
                            <h1>
                                {isRegister
                                    ? 'Create your account'
                                    : 'Welcome back'}
                            </h1>
                            <p>
                                {isRegister
                                    ? 'Start tracking in under a minute.'
                                    : 'Log in to see what is coming out of your account.'}
                            </p>
                        </header>

                        <GoogleAuthButton
                            onSuccess={onGoogleSuccess}
                            onError={onGoogleError}
                            disabled={isSubmitting}
                        />
                        {children}
                    </section>
                </div>
            </div>
        </main>
    );
}
