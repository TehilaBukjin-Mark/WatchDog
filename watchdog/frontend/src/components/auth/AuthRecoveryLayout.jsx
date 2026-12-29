import React from 'react';
import ThemeToggle from '../common/ThemeToggle.jsx';
import LanguageSwitcher from '../common/LanguageSwitcher.jsx';
import FormDialogHeading from '../common/FormDialogHeading.jsx';
import '../../styles/confirm-dialog.css';

export default function AuthRecoveryLayout({
    title,
    subtitle,
    tone = 'neutral',
    children,
    links,
}) {
    return (
        <main className="auth-page">
            <section
                className="form-dialog confirm-dialog auth-recovery-card"
                aria-labelledby="auth-recovery-title"
            >
                <div className="auth-language-row"><ThemeToggle /><LanguageSwitcher /></div>
                <FormDialogHeading title={title} tone={tone} as="h1" id="auth-recovery-title" />

                {subtitle && (
                    <div className="confirm-dialog-text auth-recovery-intro">
                        <p>{subtitle}</p>
                    </div>
                )}

                <div className="auth-recovery-content">{children}</div>

                {links && <div className="auth-links">{links}</div>}
            </section>
        </main>
    );
}
