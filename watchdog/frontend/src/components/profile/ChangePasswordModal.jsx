import { useTranslation } from 'react-i18next';
import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, X } from 'lucide-react';
import Button from '../common/Button.jsx';
import Error from '../common/Error.jsx';
import PawIcon from '../common/PawIcon.jsx';
import { MIN_PASSWORD_LENGTH } from '../../utils/auth.utils.js';
import useAvatarImage from '../../hooks/useAvatarImage.js';

function PasswordField({ id, label, value, onChange, autoComplete, disabled }) {
    const { t } = useTranslation();
    const [isVisible, setIsVisible] = useState(false);

    return (
        <div className="password-field">
            <div>
                <label htmlFor={id}>{label}</label>
                <input
                    id={id}
                    type={isVisible ? 'text' : 'password'}
                    value={value}
                    onChange={(event) => onChange(event.target.value)}
                    autoComplete={autoComplete}
                    disabled={disabled}
                    required
                />
            </div>

            <button
                type="button"
                aria-label={isVisible ? t("profile.hidePassword", { defaultValue: "Hide {{label}}", label: label.toLowerCase() }) : t("profile.showPassword", { defaultValue: "Show {{label}}", label: label.toLowerCase() })}
                onClick={() => setIsVisible((visible) => !visible)}
            >
                {isVisible ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
        </div>
    );
}

export default function ChangePasswordModal({
    isOpen,
    onClose,
    onSubmit,
    error,
    loading,
    currentPassword,
    onCurrentPasswordChange,
    newPassword,
    onNewPasswordChange,
    confirmPassword,
    onConfirmPasswordChange,
}) {
    const { t } = useTranslation();
    const greenCapDog = useAvatarImage();
    if (!isOpen) return null;

    return (
        <div className="modal-overlay">
            <div
                className="password-dialog"
                role="dialog"
                aria-modal="true"
                aria-labelledby="password-dialog-title"
            >
                <aside className="password-dialog-aside">
                    <div className="password-dialog-brand">
                        <span><PawIcon /></span>
                        WatchDog
                    </div>

                    <div className="password-dialog-mascot">
                        <img src={greenCapDog} alt="" />
                        <svg viewBox="0 0 224 224" aria-hidden="true">
                            <path
                                className="password-dialog-key"
                                transform="translate(174 158) rotate(-32) scale(.72) translate(-50 -20)"
                                fillRule="evenodd"
                                d="M18 2a18 18 0 1 0 17 24h34v10a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2V26h6v7a2 2 0 0 0 2 2h5a2 2 0 0 0 2-2V26h2a4 4 0 0 0 4-4v-4a4 4 0 0 0-4-4H35A18 18 0 0 0 18 2Zm0 11a7 7 0 1 1 0 14 7 7 0 0 1 0-14Z"
                            />
                        </svg>
                    </div>

                    <div>
                        <h3>{t("profile.locked", { defaultValue: "Your watchdog keeps the door locked." })}</h3>
                        <p>
                            {t("profile.strong", { defaultValue: "A strong password keeps your subscriptions and warranties private." })}
                        </p>
                    </div>
                </aside>

                <form
                    className="password-dialog-form"
                    onSubmit={onSubmit}
                    noValidate
                >
                    <button
                        type="button"
                        className="password-dialog-close"
                        aria-label={t("profile.close", { defaultValue: "Close" })}
                        onClick={onClose}
                        disabled={loading}
                    >
                        <X size={16} />
                    </button>

                    <h2 id="password-dialog-title">{t("profile.changePassword", { defaultValue: "Change password" })}</h2>
                    <p>{t("profile.passwordLength", { defaultValue: "Use at least {{min}} characters.", min: MIN_PASSWORD_LENGTH })}</p>

                    <div className="password-dialog-fields">
                        {error && <Error message={error} />}

                        <PasswordField
                            id="current-password"
                            label={t("profile.currentPassword", { defaultValue: "Current password" })}
                            value={currentPassword}
                            onChange={onCurrentPasswordChange}
                            autoComplete="current-password"
                            disabled={loading}
                        />

                        <PasswordField
                            id="new-password"
                            label={t("profile.newPassword", { defaultValue: "New password" })}
                            value={newPassword}
                            onChange={onNewPasswordChange}
                            autoComplete="new-password"
                            disabled={loading}
                        />

                        <PasswordField
                            id="confirm-new-password"
                            label={t("profile.repeatPassword", { defaultValue: "Repeat new password" })}
                            value={confirmPassword}
                            onChange={onConfirmPasswordChange}
                            autoComplete="new-password"
                            disabled={loading}
                        />
                    </div>

                    <div className="password-dialog-actions">
                        <Button
                            type="submit"
                            className="password-dialog-submit"
                            disabled={loading}
                        >
                            {loading ? t("profile.updating", { defaultValue: "Updating..." }) : t("profile.updatePassword", { defaultValue: "Update password" })}
                            <span><ArrowRight size={15} /></span>
                        </Button>

                        <button
                            type="button"
                            className="password-dialog-cancel"
                            onClick={onClose}
                            disabled={loading}
                        >
                            {t("profile.cancel", { defaultValue: "Cancel" })}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}
