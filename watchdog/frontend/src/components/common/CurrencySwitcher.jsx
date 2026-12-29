import React, { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AuthContext } from '../../context/AuthContext.jsx';
import {
    normalizeCurrency,
    SUPPORTED_CURRENCIES
} from '../../i18n/currencyPreference.js';
import DropdownSelect from './DropdownSelect.jsx';
import Toast from './Toast.jsx';

export default function CurrencySwitcher() {
    const { t } = useTranslation();
    const auth = useContext(AuthContext);
    const [saveFailed, setSaveFailed] = useState(false);

    const currency = normalizeCurrency(auth?.user?.preferredCurrency);

    const options = SUPPORTED_CURRENCIES.map(value => ({
        value,
        label: t('currencyDisplay.' + value)
    }));

    const busy = Boolean(
        auth?.isInitializing ||
        auth?.isSavingLanguage ||
        auth?.isSavingCurrency
    );

    const handleChange = async next => {
        setSaveFailed(false);

        try {
            await auth.changePreferredCurrency(next);
        } catch {
            setSaveFailed(true);
        }
    };

    return (
        <>
            <DropdownSelect
                className="wd-currency-switcher"
                label={t('currencyDisplay.label')}
                value={currency}
                options={options}
                disabled={busy || !auth?.user}
                busy={Boolean(auth?.isSavingCurrency)}
                onChange={handleChange}
            />

            {saveFailed && (
                <Toast
                    message={t('currencyDisplay.saveFailed')}
                    type="error"
                    onClose={() => setSaveFailed(false)}
                />
            )}
        </>
    );
}
