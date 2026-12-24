import React, { useContext, useState } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AuthContext } from '../../context/AuthContext.jsx';
import Toast from './Toast.jsx';

export default function LanguageSwitcher() {
    const { t, i18n } = useTranslation();
    const auth = useContext(AuthContext);
    const [saveFailed, setSaveFailed] = useState(false);

    const language = i18n.resolvedLanguage === 'he' ? 'he' : 'en';
    const busy = Boolean(auth?.isInitializing || auth?.isSavingLanguage);

    const handleChange = async (event) => {
        const next = event.target.value;
        setSaveFailed(false);
        try {
            if (auth?.changePreferredLanguage) {
                await auth.changePreferredLanguage(next);
            } else {
                await i18n.changeLanguage(next);
            }
        } catch {
            setSaveFailed(true);
        }
    };

    return (
        <>
            <div className="wd-language-switcher">
                <Globe size={17} aria-hidden="true" />

                <select
                    aria-label={t('language.label')}
                    value={language}
                    disabled={busy}
                    aria-busy={Boolean(auth?.isSavingLanguage)}
                    onChange={handleChange}
                >
                    <option value="en" lang="en">English</option>
                    <option value="he" lang="he">עברית</option>
                </select>
            </div>
            {saveFailed && (
                <Toast
                    message={t('language.saveFailed')}
                    type="error"
                    onClose={() => setSaveFailed(false)}
                />
            )}
        </>
    );
}
