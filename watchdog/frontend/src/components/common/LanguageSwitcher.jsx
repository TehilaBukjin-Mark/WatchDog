import React, { useContext, useState } from 'react';
import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { AuthContext } from '../../context/AuthContext.jsx';
import DropdownSelect from './DropdownSelect.jsx';
import Toast from './Toast.jsx';

const LANGUAGES = [
    { value: 'en', label: 'English', lang: 'en' },
    { value: 'he', label: 'עברית', lang: 'he' },
];

export default function LanguageSwitcher() {
    const { t, i18n } = useTranslation();
    const auth = useContext(AuthContext);
    const [saveFailed, setSaveFailed] = useState(false);

    const language = i18n.resolvedLanguage === 'he' ? 'he' : 'en';
    const busy = Boolean(auth?.isInitializing || auth?.isSavingLanguage || auth?.isSavingCurrency);

    const handleChange = async (next) => {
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
            <DropdownSelect
                className="wd-language-switcher"
                label={t('language.label')}
                value={language}
                options={LANGUAGES}
                icon={Globe}
                disabled={busy}
                busy={Boolean(auth?.isSavingLanguage)}
                onChange={handleChange}
            />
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
