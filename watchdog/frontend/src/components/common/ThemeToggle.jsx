import React, { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { applyTheme, getCurrentTheme } from '../../utils/theme.utils.js';

export default function ThemeToggle() {
    const { t } = useTranslation();
    const [theme, setTheme] = useState(getCurrentTheme);
    const isDark = theme === 'dark';
    const label = t(isDark ? 'theme.useLight' : 'theme.useDark');

    return (
        <button
            type="button"
            className="wd-theme-toggle"
            aria-label={label}
            title={label}
            onClick={() => setTheme(applyTheme(isDark ? 'light' : 'dark'))}
        >
            {isDark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
        </button>
    );
}
