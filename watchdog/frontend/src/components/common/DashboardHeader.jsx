import React from 'react';
import { Link } from 'react-router-dom';

import { LogOut, UserRound } from 'lucide-react';

export default function DashboardHeader({ user, onLogout }) {


    const initial =
        user?.name?.trim()?.charAt(0)?.toUpperCase() || 'U';

    return (
        <header className="dashboard-header">
            <Link to="/subscriptions" className="dashboard-brand">
                <span className="dashboard-brand-icon">
                    <svg viewBox="0 0 48 48" aria-hidden="true">
                        <g fill="currentColor">
                            <ellipse cx="12" cy="16" rx="4.4" ry="6.2"
                                transform="rotate(-25 12 16)" />
                            <ellipse cx="21" cy="10" rx="4.4" ry="6" />
                            <ellipse cx="31" cy="11" rx="4.4" ry="6"
                                transform="rotate(15 31 11)" />
                            <ellipse cx="38" cy="19" rx="4.2" ry="5.7"
                                transform="rotate(30 38 19)" />
                            <path d="M13 33 C13 27 19 20 24 20
                                C30 20 36 28 36 33
                                C36 41 13 41 13 33Z" />
                        </g>
                    </svg>
                </span>

                <span>WatchDog</span>
            </Link>

            <div className="dashboard-header-actions">

                <details className="dashboard-account">
                    <summary
                        className="dashboard-avatar"
                        aria-label="Account menu"
                    >
                        {initial}
                    </summary>

                    <div className="dashboard-account-menu">
                        <Link to="/profile">
                            <UserRound size={17} />
                            My profile
                        </Link>

                        <button type="button" onClick={onLogout}>
                            <LogOut size={17} />
                            Logout
                        </button>
                    </div>
                </details>

            </div>
        </header>
    );
}
