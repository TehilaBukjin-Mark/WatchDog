
import React, { useState } from 'react';
import {
    Eye,
    EyeOff,
    CircleAlert
} from 'lucide-react';

export default function AuthInput({
    id,
    label,
    icon: Icon,
    type = 'text',
    placeholder,
    value,
    onChange,
    autoComplete,
    disabled = false,
    required = false,
    error = '',
    hint = ''
}) {
    const [showPassword, setShowPassword] = useState(false);

    const isPassword = type === 'password';

    const inputType = isPassword && showPassword
        ? 'text'
        : type;

    const descriptionId = error
        ? `${id}-error`
        : hint
            ? `${id}-hint`
            : undefined;

    return (
        <div className="auth-field">
            <div
                className={`auth-input-shell ${
                    error ? 'auth-input-invalid' : ''
                }`}
            >
                {Icon && (
                    <Icon
                        className="auth-input-icon"
                        size={20}
                        aria-hidden="true"
                    />
                )}

                <input
                    id={id}
                    type={inputType}
                    aria-label={label}
                    placeholder={placeholder}
                    value={value}
                    onChange={onChange}
                    autoComplete={autoComplete}
                    disabled={disabled}
                    required={required}
                    aria-invalid={Boolean(error)}
                    aria-describedby={descriptionId}
                />

                {isPassword && (
                    <button
                        type="button"
                        className="auth-password-toggle"
                        onClick={() =>
                            setShowPassword((prev) => !prev)
                        }
                        aria-label={
                            showPassword
                                ? `Hide ${label.toLowerCase()}`
                                : `Show ${label.toLowerCase()}`
                        }
                        disabled={disabled}
                    >
                        {showPassword
                            ? <EyeOff size={19} />
                            : <Eye size={19} />
                        }
                    </button>
                )}

                {error && !isPassword && (
                    <CircleAlert
                        className="auth-error-icon"
                        size={18}
                        aria-hidden="true"
                    />
                )}
            </div>

            {error ? (
                <p
                    id={`${id}-error`}
                    className="auth-field-error"
                    role="alert"
                >
                    {error}
                </p>
            ) : hint ? (
                <p
                    id={`${id}-hint`}
                    className="auth-field-hint"
                >
                    {hint}
                </p>
            ) : null}
        </div>
    );
}
