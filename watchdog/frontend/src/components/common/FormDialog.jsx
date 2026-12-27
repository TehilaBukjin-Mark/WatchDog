import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import React from 'react';
import { formatShortMonthDate } from '../../utils/products.utils.js';
import '../../styles/form-dialog.css';

// Shared building blocks for the add / edit dialogs.

export function FormDialogTitle({ action, subject }) {
    return (
        <h2 className="form-dialog-title">
            {action} <strong>{subject}</strong>
        </h2>
    );
}

export function Field({ id, label, className = '', error = '', children }) {
    const { t } = useTranslation();
    return (
        <div className={`dialog-field ${error ? 'has-error' : ''} ${className}`.trim()}>
            <label className="dialog-field-label" htmlFor={id}>{label}</label>
            <div className="dialog-field-box">{children}</div>
            {error && (
                <p id={`${id}-error`} className="dialog-field-error" role="alert">{localizeMessage(error, t)}</p>
            )}
        </div>
    );
}

export function SelectField({ id, label, options, className, ...props }) {
    return (
        <Field id={id} label={label} className={className}>
            <select id={id} {...props}>
                {options.map((option) => (
                    <option key={option.value} value={option.value}>
                        {option.label}
                    </option>
                ))}
            </select>
        </Field>
    );
}

// A native date input, with a readable date shown while it is not being edited.
export function DateField({ id, label, value, className = '', error = '', formatValue = formatShortMonthDate, ...props }) {
    return (
        <Field
            id={id}
            label={label}
            error={error}
            className={`dialog-field--date ${value ? 'has-value' : ''} ${className}`.trim()}
        >
            <input
                id={id}
                type="date"
                value={value}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : undefined}
                {...props}
            />
            {value && (
                <span className="dialog-date-text" aria-hidden="true">
                    {formatValue(value)}
                </span>
            )}
        </Field>
    );
}

export function ChoiceField({ label, name, options, value, onChange, disabled, className = '' }) {
    return (
        <fieldset className={`dialog-choices ${className}`.trim()}>
            <legend className="dialog-field-label">{label}</legend>
            <div className="dialog-choices-options">
                {options.map((option) => (
                    <label
                        key={option.value}
                        className={`dialog-choice ${value === option.value ? 'is-selected' : ''}`.trim()}
                    >
                        <input
                            type="radio"
                            name={name}
                            value={option.value}
                            checked={value === option.value}
                            onChange={() => onChange(option.value)}
                            disabled={disabled}
                        />
                        <span>{option.label}</span>
                    </label>
                ))}
            </div>
        </fieldset>
    );
}
