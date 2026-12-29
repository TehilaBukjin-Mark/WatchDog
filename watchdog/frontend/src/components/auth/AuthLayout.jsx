import { formatLocalizedCurrency } from '../../i18n/formatters.js';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../common/LanguageSwitcher.jsx';
import ThemeToggle from '../common/ThemeToggle.jsx';
import React from 'react';
import { GoogleLogin, GoogleOAuthProvider } from '@react-oauth/google';
import Button from '../common/Button.jsx';
import PawIcon from '../common/PawIcon.jsx';
import greenCapDog from '../../assets/watchdog/green-cap-dog.webp';
import '../../styles/auth-redesign.css';

function GoogleAuthButton({ onSuccess, onError, disabled }) {
    const { t, i18n } = useTranslation();
    const googleLocale = i18n.resolvedLanguage === 'he' ? 'he' : 'en';
    const isGoogleConfigured =
        typeof window !== 'undefined' &&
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
                    <GoogleOAuthProvider key={googleLocale} clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID.trim()} locale={googleLocale}>
                        <GoogleLogin
                        onSuccess={onSuccess}
                        onError={onError}
                        theme="outline"
                        size="large"
                        text="continue_with"
                        shape="rectangular" />
                    </GoogleOAuthProvider>
                </div>
                <div className="wd-auth-divider">
                    <span>{t("auth.continueEmail")}</span>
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
                    {t("auth.google", { defaultValue: "Continue with Google" })}
                </span>
            </Button>
            <div className="wd-auth-divider">
                <span>{t("auth.continueEmail", { defaultValue: "or continue with email" })}</span>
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
    const { t, i18n } = useTranslation();
    const isRegister = mode === 'register';

    return (
        <main className={`wd-auth-page wd-auth-page--${mode}`}>
            <div className="wd-auth-topbar">
            <div className="wd-auth-brand">
                <span className="wd-auth-brand-icon">
                    <PawIcon />
                </span>
                <span>WatchDog</span>
            </div>

            <div className="wd-preferences">
                <ThemeToggle />
                <LanguageSwitcher />
            </div>
            </div>

            <div className="wd-auth-grid">
                <section className="wd-auth-intro">
                    <h2>
                        {isRegister ? t("auth.meetYour", { defaultValue: "Meet your" }) : t("auth.nothing", { defaultValue: "We bark" })}
                        <span>
                            {isRegister ? t("auth.watchdog", { defaultValue: "watchdog." }) : t("auth.slipsPast", { defaultValue: "before it bills." })}
                        </span>
                    </h2>
                    <p>
                        {t("auth.intro", { defaultValue: "Track subscriptions, catch ending trials, and keep every receipt and warranty in one place." })}
                    </p>

                    <div className="wd-auth-preview" aria-hidden="true">
                        <div className="wd-auth-notice">
                            <span className="wd-notice-icon wd-notice-netflix">N</span>
                            <div>
                                <strong>{t("auth.netflix", { defaultValue: "Netflix charges tomorrow" })}</strong>
                                <small>{t("auth.yourShare", { defaultValue: "{{amount}} - your share", amount: formatLocalizedCurrency(18.30, "ILS", i18n.language) })}</small>
                            </div>
                        </div>

                        <div className="wd-auth-notice">
                            <span className="wd-notice-icon wd-notice-spotify">S</span>
                            <div>
                                <strong>{t("auth.spotify", { defaultValue: "Spotify trial ends tomorrow" })}</strong>
                                <small>{t("auth.thenMonthly", { defaultValue: "Then {{amount}} per month", amount: formatLocalizedCurrency(23.90, "ILS", i18n.language) })}</small>
                            </div>
                        </div>
                    </div>
                </section>

                <div className="wd-auth-panel">
                    <div className="wd-auth-mascot">
                        <img src={greenCapDog} alt="" />
                    </div>

                    <section className="wd-auth-card">
                        <header className="wd-auth-heading">
                            <h1>
                                {isRegister
                                    ? t("auth.createAccount", { defaultValue: "Create your account" })
                                    : t("auth.welcome", { defaultValue: "Welcome back" })}
                            </h1>
                            <p>
                                {isRegister
                                    ? t("auth.registerIntro", { defaultValue: "Start tracking in under a minute." })
                                    : t("auth.loginIntro", { defaultValue: "Log in to see what is coming out of your account." })}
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
