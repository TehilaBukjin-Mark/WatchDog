import React from 'react';
import PawIcon from '../common/PawIcon.jsx';
import ThemeToggle from '../common/ThemeToggle.jsx';
import LanguageSwitcher from '../common/LanguageSwitcher.jsx';
import '../../styles/auth-redesign.css';

export default function AuthTopBar() {
    return (
        <div className="wd-auth-topbar">
            <div className="wd-auth-brand">
                <span className="wd-auth-brand-icon"><PawIcon /></span>
                <span>WatchDog</span>
            </div>
            <div className="wd-preferences">
                <ThemeToggle />
                <LanguageSwitcher />
            </div>
        </div>
    );
}
