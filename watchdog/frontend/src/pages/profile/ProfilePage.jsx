import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import AvatarPickerModal from '../../components/profile/AvatarPickerModal.jsx';
import React, { useEffect, useState } from 'react';
import { Camera } from 'lucide-react';
import useLogoutRedirect from '../../hooks/useLogoutRedirect.js';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import CardHeading from '../../components/common/CardHeading.jsx';
import { Input } from '../../components/common/FormControls.jsx';
import Toggle from '../../components/common/Toggle.jsx';
import Modal from '../../components/common/Modal.jsx';
import Error from '../../components/common/Error.jsx';
import ChangePasswordModal from '../../components/profile/ChangePasswordModal.jsx';
import useAuth from '../../hooks/useAuth.js';
import * as userApi from '../../api/user.api.js';

import {
    getApiErrorMessage,
    isValidEmail,
    isValidName,
    MIN_NAME_LENGTH,
    MAX_NAME_LENGTH,
    MIN_PASSWORD_LENGTH
} from '../../utils/auth.utils.js';

import UserAvatar from '../../components/common/UserAvatar.jsx';
import '../../styles/profile.css';

export default function ProfilePage() {
    const { t } = useTranslation();
    const { user, updateUserState } = useAuth();


    // Modal state

    const [isAvatarOpen, setIsAvatarOpen] = useState(false);
    const [isPasswordOpen, setIsPasswordOpen] = useState(false);
    const [isEmailOpen, setIsEmailOpen] = useState(false);

    // Profile details

    const [name, setName] = useState(user?.name || '');

    const [emailNotificationsEnabled, setEmailNotificationsEnabled] =
        useState(user?.emailNotificationsEnabled ?? true);

    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState('');
    const [profileSuccess, setProfileSuccess] = useState('');

    // Password form

    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');

    const [passwordLoading, setPasswordLoading] = useState(false);
    const [passwordError, setPasswordError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');

    // Email change form

    const [newEmail, setNewEmail] = useState('');
    const [emailChangePassword, setEmailChangePassword] = useState('');

    const [emailLoading, setEmailLoading] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [emailSuccess, setEmailSuccess] = useState('');

    // Synchronize user details

    useEffect(() => {
        if (user) {
            setName(user.name || '');

            setEmailNotificationsEnabled(
                user.emailNotificationsEnabled ?? true
            );
        }
    }, [user?._id, user?.name, user?.emailNotificationsEnabled]);

    // Update profile

    const handleProfileSubmit = async (event) => {
        event.preventDefault();

        setProfileError('');
        setProfileSuccess('');

        if (!isValidName(name)) {
            setProfileError(
                `Full name must contain between ${MIN_NAME_LENGTH} and ${MAX_NAME_LENGTH} characters.`
            );
            return;
        }

        setProfileLoading(true);

        try {
            const response = await userApi.updateProfile({
                name: name.trim(),
                emailNotificationsEnabled
            });

            const updatedUser =
                response?.data?.user ?? response?.data;

            if (!updatedUser?._id && !updatedUser?.email) {
                throw new globalThis.Error('Invalid profile response');
            }

            updateUserState(updatedUser);

            setProfileSuccess(
                response?.message ||
                'Profile updated successfully.'
            );
        } catch (err) {
            setProfileError(
                getApiErrorMessage(
                    err,
                    'Failed to update profile.'
                )
            );
        } finally {
            setProfileLoading(false);
        }
    };

    const isGoogleAccount = user?.authProvider === 'google';

    // Change password

    const handlePasswordSubmit = async (event) => {
        event.preventDefault();
        if (isGoogleAccount) return;

        setPasswordError('');
        setPasswordSuccess('');

        if (!currentPassword) {
            setPasswordError('Current password is required.');
            return;
        }

        if (newPassword.length < MIN_PASSWORD_LENGTH) {
            setPasswordError(
                `New password must be at least ${MIN_PASSWORD_LENGTH} characters.`
            );
            return;
        }

        if (newPassword === currentPassword) {
            setPasswordError(
                'New password must be different from the current password.'
            );
            return;
        }

        if (newPassword !== confirmNewPassword) {
            setPasswordError('New passwords do not match.');
            return;
        }

        setPasswordLoading(true);

        try {
            const response = await userApi.changePassword({
                currentPassword,
                newPassword
            });

            setPasswordSuccess(
                response?.message ||
                'Password updated successfully.'
            );

            setCurrentPassword('');
            setNewPassword('');
            setConfirmNewPassword('');
            setIsPasswordOpen(false);

        } catch (err) {
            setPasswordError(
                getApiErrorMessage(
                    err,
                    'Failed to update password.'
                )
            );
        } finally {
            setPasswordLoading(false);
        }
    };

    // Request email change

    const handleEmailChangeSubmit = async (event) => {
        event.preventDefault();
        if (isGoogleAccount) return;

        setEmailError('');
        setEmailSuccess('');

        if (!isValidEmail(newEmail)) {
            setEmailError(
                'Please enter a valid new email address.'
            );
            return;
        }

        if (
            newEmail.trim().toLowerCase() ===
            user?.email?.toLowerCase()
        ) {
            setEmailError(
                'New email must be different from your current email.'
            );
            return;
        }

        if (!emailChangePassword) {
            setEmailError(
                'Current password is required to change your email.'
            );
            return;
        }

        setEmailLoading(true);

        try {
            const response = await userApi.requestEmailChange({
                newEmail: newEmail.trim(),
                currentPassword: emailChangePassword
            });

            const pendingEmail =
                response?.data?.pendingEmail || newEmail.trim();

            updateUserState({ pendingEmail });

            setEmailSuccess(
                response?.message ||
                'Verification email sent to the new address.'
            );

            setNewEmail('');
            setEmailChangePassword('');
            setIsEmailOpen(false);

        } catch (err) {
            setEmailError(
                getApiErrorMessage(
                    err,
                    'Failed to request email change.'
                )
            );
        } finally {
            setEmailLoading(false);
        }
    };

    // Logout

    const handleLogout = useLogoutRedirect();

    // Modal handlers

    const closePasswordModal = () => {
        if (passwordLoading) return;

        setIsPasswordOpen(false);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setPasswordError('');
    };

    const closeEmailModal = () => {
        if (emailLoading) return;

        setIsEmailOpen(false);
        setNewEmail('');
        setEmailChangePassword('');
        setEmailError('');
    };

    return (
        <section className="profile-redesign wd-ui">

            {/* Page heading */}

            <div className="profile-page-heading">
                <h1>{t("profile.title", { defaultValue: "Profile" })}</h1>
                <p>
                    {t("profile.subtitle", { defaultValue: "Your account, notifications and security." })}
                </p>
            </div>

            <div className="profile-grid">

                {/* Profile summary */}

                <Card className="wd-card wd-card--sage profile-summary-card">

                    <div className="profile-identity">

                        <div className="profile-avatar" data-avatar={user?.avatarId}>
                            <UserAvatar avatarId={user?.avatarId} size={96} />
                        </div>
                        <button
                            type="button"
                            className="avatar-change-button"
                            onClick={() => setIsAvatarOpen(true)}
                        >
                            <span className="avatar-change-icon">
                                <Camera aria-hidden="true" />
                            </span>
                            {t("avatar.change")}
                        </button>

                        <h2>
                            {user?.name || t("profile.user", { defaultValue: "WatchDog user" })}
                        </h2>

                        <p><bdi>{user?.email}</bdi></p>

                    </div>

                    <Button
                        variant="outline"
                        className="profile-logout"
                        onClick={handleLogout}
                    >
                        {t("profile.logout", { defaultValue: "Log out" })}
                    </Button>

                </Card>

                {/* Settings */}

                <div className="profile-settings">

                    {/* Account details */}

                    <Card className="wd-card">

                        <form
                            className="wd-form"
                            onSubmit={handleProfileSubmit}
                            noValidate
                        >
                            <CardHeading
                                title={t("profile.details", { defaultValue: "Account details" })}
                                description={t("profile.detailsHint", { defaultValue: "How you appear and how we reach you." })}
                                action={
                                    <Button
                                        type="submit"
                                        disabled={
                                            profileLoading || emailLoading
                                        }
                                    >
                                        {profileLoading
                                            ? t("profile.saving", { defaultValue: "Saving..." })
                                            : t("profile.saveChanges", { defaultValue: "Save changes" })}
                                    </Button>
                                }
                            />

                            {profileError && (
                                <Error message={profileError} />
                            )}

                            {profileSuccess && (
                                <div
                                    className="status-banner status-banner--success"
                                    role="status"
                                >
                                    {localizeMessage(profileSuccess, t)}
                                </div>
                            )}

                            <div className="wd-form-grid">

                                <Input
                                    id="profile-name"
                                    label={t("profile.fullName", { defaultValue: "Full name" })}
                                    type="text"
                                    value={name}
                                    onChange={e =>
                                        setName(e.target.value)
                                    }
                                    autoComplete="name"
                                    disabled={
                                        profileLoading || emailLoading
                                    }
                                    required
                                />

                                <Input
                                    id="profile-email"
                                    label={t("profile.email", { defaultValue: "Email" })}
                                    type="email"
                                    value={user?.email || ''}
                                    readOnly
                                />

                            </div>

                            {isGoogleAccount ? (
                                <p className="wd-form-hint">
                                    {t("profile.googleManagedEmail")}
                                </p>
                            ) : (
                                <Button
                                variant="outline"
                                className="profile-email-button"
                                disabled={
                                    profileLoading || emailLoading
                                }
                                onClick={() => {
                                    setEmailError('');
                                    setEmailSuccess('');
                                    setIsEmailOpen(true);
                                }}
                            >
                                {t("profile.changeEmail", { defaultValue: "Change email address" })}
                            </Button>
                            )}

                            {emailSuccess && (
                                <div
                                    className="status-banner status-banner--success"
                                    role="status"
                                >
                                    {localizeMessage(emailSuccess, t)}
                                </div>
                            )}

                            {!isGoogleAccount && user?.pendingEmail && (
                                <div
                                    className="status-banner status-banner--info"
                                    role="status"
                                >
                                    {t("profile.pending", { defaultValue: "Pending verification for" })}{' '}
                                    <strong>
                                        <bdi>{user.pendingEmail}</bdi>
                                    </strong>.
                                </div>
                            )}

                        </form>

                    </Card>

                    {/* Notifications */}

                    <Card className="wd-card">

                        <CardHeading
                            title={t("profile.notifications", { defaultValue: "Notifications" })}
                            description={t("profile.notificationsHint", { defaultValue: "Choose where WatchDog reminds you." })}
                        />

                        <div className="profile-notification-grid">

                            <div className="profile-notification-setting">

                                <div>
                                    <strong>{t("profile.reminders", { defaultValue: "Email reminders" })}</strong>

                                    <p>
                                        {t("profile.sentToEmail", { defaultValue: "Sent to your email address" })}
                                    </p>
                                </div>

                                <Toggle
                                    label={t("profile.reminders", { defaultValue: "Email reminders" })}
                                    checked={emailNotificationsEnabled}
                                    onChange={setEmailNotificationsEnabled}
                                    disabled={
                                        profileLoading || emailLoading
                                    }
                                />

                            </div>

                        </div>

                        {emailNotificationsEnabled !==
                            (user?.emailNotificationsEnabled ?? true) && (
                            <p className="wd-form-hint profile-save-hint">
                                {t("profile.saveHint", { defaultValue: "Select Save changes above to save your notification preferences." })}
                            </p>
                        )}

                    </Card>

                    {/* Password */}

                    {isGoogleAccount ? (
                        <Card className="wd-card">
                            <CardHeading
                                title={t("profile.accountSecurity")}
                                description={t("profile.connectedGoogle")}
                            />
                            <p className="wd-form-hint">
                                {t("profile.googleManagedPassword")}
                            </p>
                        </Card>
                    ) : (
                        <Card className="wd-card">

                        <CardHeading
                            title={t("profile.password", { defaultValue: "Password" })}
                            description={t("profile.passwordHint", { defaultValue: "Manage your account password." })}
                            action={
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setPasswordError('');
                                        setPasswordSuccess('');
                                        setIsPasswordOpen(true);
                                    }}
                                >
                                    {t("profile.changePassword", { defaultValue: "Change password" })}
                                </Button>
                            }
                        />

                        {passwordSuccess && (
                            <div
                                className="status-banner status-banner--success"
                                role="status"
                            >
                                {localizeMessage(passwordSuccess, t)}
                            </div>
                        )}

                    </Card>
                    )}

                </div>

            </div>

            {isAvatarOpen && <AvatarPickerModal onClose={() => setIsAvatarOpen(false)} />}

            {/* Password modal */}

            <ChangePasswordModal
                isOpen={!isGoogleAccount && isPasswordOpen}
                onClose={closePasswordModal}
                onSubmit={handlePasswordSubmit}
                error={passwordError}
                loading={passwordLoading}
                currentPassword={currentPassword}
                onCurrentPasswordChange={setCurrentPassword}
                newPassword={newPassword}
                onNewPasswordChange={setNewPassword}
                confirmPassword={confirmNewPassword}
                onConfirmPasswordChange={setConfirmNewPassword}
            />

            {/* Email modal */}

            <Modal
                isOpen={!isGoogleAccount && isEmailOpen}
                onClose={closeEmailModal}
                title={t("profile.changeEmail", { defaultValue: "Change email address" })}
            >

                <form
                    className="wd-form"
                    onSubmit={handleEmailChangeSubmit}
                    noValidate
                >

                    <p className="wd-form-hint">
                        {t("profile.emailVerifyHint", { defaultValue: "Your new email address must be verified." })}
                    </p>

                    {emailError && (
                        <Error message={emailError} />
                    )}

                    <Input
                        id="new-email"
                        label={t("profile.newEmail", { defaultValue: "New email address" })}
                        type="email"
                        value={newEmail}
                        onChange={e =>
                            setNewEmail(e.target.value)
                        }
                        autoComplete="email"
                        disabled={emailLoading}
                        required
                    />

                    <Input
                        id="email-change-password"
                        label={t("profile.currentPassword", { defaultValue: "Current password" })}
                        type="password"
                        value={emailChangePassword}
                        onChange={e =>
                            setEmailChangePassword(e.target.value)
                        }
                        autoComplete="current-password"
                        disabled={emailLoading}
                        required
                    />

                    <div className="wd-form-actions">

                        <Button
                            variant="outline"
                            onClick={closeEmailModal}
                            disabled={emailLoading}
                        >
                            {t("profile.cancel", { defaultValue: "Cancel" })}
                        </Button>

                        <Button
                            type="submit"
                            disabled={emailLoading}
                        >
                            {emailLoading
                                ? t("profile.sending", { defaultValue: "Sending..." })
                                : t("profile.requestEmail", { defaultValue: "Request email change" })}
                        </Button>

                    </div>

                </form>

            </Modal>

        </section>
    );
}
