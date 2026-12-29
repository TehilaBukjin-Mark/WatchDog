import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff } from 'lucide-react';
import { Field } from './FormDialog.jsx';

export default function DialogPasswordField({
    id, label, value, onChange, autoComplete, disabled,
}) {
    const { t } = useTranslation();
    const [isVisible, setIsVisible] = useState(false);

    return (
        <Field id={id} label={label} className="dialog-password-field">
            <input
                id={id}
                type={isVisible ? 'text' : 'password'}
                dir="ltr"
                value={value}
                onChange={(event) => onChange(event.target.value)}
                autoComplete={autoComplete}
                disabled={disabled}
                required
            />
            <button
                type="button"
                className="dialog-field-add dialog-password-toggle"
                aria-label={isVisible ? t("profile.hidePassword", { defaultValue: "Hide {{label}}", label: label.toLowerCase() }) : t("profile.showPassword", { defaultValue: "Show {{label}}", label: label.toLowerCase() })}
                onClick={() => setIsVisible((visible) => !visible)}
                disabled={disabled}
            >
                {isVisible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
        </Field>
    );
}
