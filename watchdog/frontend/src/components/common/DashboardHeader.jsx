import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import { LogOut, UserRound } from 'lucide-react';

export default function DashboardHeader({ user, onLogout }) {
    const { t } = useTranslation();


    const accountRef = useRef(null);

    const closeAccountMenu = () => {
        if (accountRef.current) {
            accountRef.current.open = false;
        }
    };

    useEffect(() => {
        const handleOutsideClick = (event) => {
            const menu = accountRef.current;

            if (menu?.open && !menu.contains(event.target)) {
                menu.open = false;
            }
        };

        const handleEscape = (event) => {
            if (event.key === 'Escape') {
                closeAccountMenu();
            }
        };

        document.addEventListener('pointerdown', handleOutsideClick);
        document.addEventListener('keydown', handleEscape);

        return () => {
            document.removeEventListener('pointerdown', handleOutsideClick);
            document.removeEventListener('keydown', handleEscape);
        };
    }, []);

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
                <LanguageSwitcher />

                <details ref={accountRef} className="dashboard-account">
                    <summary
                        className="dashboard-avatar"
                        aria-label={t('account.accountMenu')}
                    >
                        {initial}
                    </summary>

                    <div className="dashboard-account-menu">
                        <div className="dashboard-account-identity">
                            <span className="dashboard-account-initial">
                                {initial}
                            </span>
                            <div className="dashboard-account-name">
                                <strong>{user?.name?.trim() || t('account.user')}</strong>
                                <small>{t('account.myAccount')}</small>
                            </div>
                        </div>
                        <Link to="/profile" onClick={closeAccountMenu}>
                            <UserRound size={17} />
                            {t('account.myProfile')}
                        </Link>

                        <button type="button" onClick={() => { closeAccountMenu(); onLogout(); }}>
                            <LogOut size={17} />
                            {t('account.logout')}
                        </button>
                    </div>
                </details>

            </div>
        </header>
    );
}
