import React from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export default function LanguageSwitcher() {
    const { t, i18n } = useTranslation();

    const language =
        i18n.resolvedLanguage === 'he' ? 'he' : 'en';

    return (
        <div className="wd-language-switcher">
            <Globe size={17} aria-hidden="true" />

            <select
                aria-label={t('language.label')}
                value={language}
                onChange={(event) => {
                    void i18n.changeLanguage(event.target.value);
                }}
            >
                <option value="en" lang="en">English</option>
                <option value="he" lang="he">עברית</option>
            </select>
        </div>
    );
}