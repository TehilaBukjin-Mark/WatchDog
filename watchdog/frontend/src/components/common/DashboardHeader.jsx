import { useTranslation } from 'react-i18next';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import ThemeToggle from './ThemeToggle.jsx';
import CurrencySwitcher from './CurrencySwitcher.jsx';
import UserAvatar from './UserAvatar.jsx';
import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import { LogOut, UserRound } from 'lucide-react';
import PawIcon from './PawIcon.jsx';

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



    const initial = Array.from(user?.name?.trim() || 'U')[0].toUpperCase();

    return (
        <header className="dashboard-header">
            <Link to="/subscriptions" className="dashboard-brand">
                <span className="dashboard-brand-icon">
                    <PawIcon />
                </span>

                <span>WatchDog</span>
            </Link>

            <div className="dashboard-header-actions">
                <ThemeToggle />
                <LanguageSwitcher />
                <CurrencySwitcher />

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
                                <UserAvatar avatarId={user?.avatarId} size={32} />
                            </span>
                            <div className="dashboard-account-name">
                                <strong dir="auto">{user?.name?.trim() || t('account.user')}</strong>
                                <small title={user?.email}><bdi>{user?.email || t('account.myAccount')}</bdi></small>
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
