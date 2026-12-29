import React from 'react';
import AuthTopBar from './AuthTopBar.jsx';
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
        <main className="wd-auth-page wd-auth-page--recovery">
            <AuthTopBar />
            <section
                className="form-dialog confirm-dialog auth-recovery-card"
                aria-labelledby="auth-recovery-title"
            >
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
