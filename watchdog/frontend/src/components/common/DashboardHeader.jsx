import React from 'react';
import { Link } from 'react-router-dom';

import { LogOut, UserRound } from 'lucide-react';
import PawIcon from './PawIcon.jsx';

export default function DashboardHeader({ user, onLogout }) {


    const initial =
        user?.name?.trim()?.charAt(0)?.toUpperCase() || 'U';

    return (
        <header className="dashboard-header">
            <Link to="/subscriptions" className="dashboard-brand">
                <span className="dashboard-brand-icon">
                    <PawIcon />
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
