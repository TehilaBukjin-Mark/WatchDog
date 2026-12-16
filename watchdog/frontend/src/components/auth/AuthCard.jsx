
import React from 'react';

export default function AuthCard({
    title,
    subtitle,
    mascot,
    children
}) {
    return (
        <main className="auth-experience">
            <section className="auth-shell">

                <div className="auth-brand">
                    <svg
                        width="30"
                        height="30"
                        viewBox="0 0 64 64"
                        fill="currentColor"
                        aria-hidden="true"
                    >
                        <ellipse cx="10" cy="27" rx="7" ry="10"
                            transform="rotate(-25 10 27)" />
                        <ellipse cx="23" cy="13" rx="8" ry="11"
                            transform="rotate(-10 23 13)" />
                        <ellipse cx="42" cy="13" rx="8" ry="11"
                            transform="rotate(10 42 13)" />
                        <ellipse cx="55" cy="27" rx="7" ry="10"
                            transform="rotate(25 55 27)" />
                        <path d="M32 28 C23 28 20 38 14 44
                            C4 58 17 64 27 59 Q32 56 37 59
                            C47 64 60 58 50 44
                            C44 38 41 28 32 28Z" />
                    </svg>

                    <span>WatchDog</span>
                </div>

                {mascot && (
                    <div className="auth-mascot">
                        <img src={mascot} alt="" />
                    </div>
                )}

                <div className="auth-heading">
                    <h1>{title}</h1>
                    {subtitle && <p>{subtitle}</p>}
                </div>

                <div className="auth-content">
                    {children}
                </div>

            </section>
        </main>
    );
}
