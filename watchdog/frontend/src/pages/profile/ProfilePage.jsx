import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import Card from '../../components/common/Card.jsx';
import CardHeading from '../../components/common/CardHeading.jsx';
import { Input } from '../../components/common/FormControls.jsx';
import Toggle from '../../components/common/Toggle.jsx';
import Modal from '../../components/common/Modal.jsx';
import Error from '../../components/common/Error.jsx';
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

import detectiveDog from '../../assets/watchdog/detective-dog.png';
import '../../styles/profile.css';

export default function ProfilePage() {
    const { user, logout, updateUserState } = useAuth();
    const navigate = useNavigate();

    // Modal state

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
    }, [user]);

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

    const handleLogout = () => {
        logout();
        navigate('/login', { replace: true });
    };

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
                <h1>Profile</h1>
                <p>
                    Your account, notifications and security.
                </p>
            </div>

            <div className="profile-grid">

                {/* Profile summary */}

                <Card className="wd-card wd-card--sage profile-summary-card">

                    <div className="profile-identity">

                        <div className="profile-avatar">
                            <img
                                src={detectiveDog}
                                alt="WatchDog mascot"
                            />
                        </div>

                        <h2>
                            {user?.name || 'WatchDog user'}
                        </h2>

                        <p>{user?.email}</p>

                    </div>

                    <Button
                        variant="outline"
                        className="profile-logout"
                        onClick={handleLogout}
                    >
                        Log out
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
                                title="Account details"
                                description="How you appear and how we reach you."
                                action={
                                    <Button
                                        type="submit"
                                        disabled={
                                            profileLoading || emailLoading
                                        }
                                    >
                                        {profileLoading
                                            ? 'Saving...'
                                            : 'Save changes'}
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
                                    {profileSuccess}
                                </div>
                            )}

                            <div className="wd-form-grid">

                                <Input
                                    id="profile-name"
                                    label="Full name"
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
                                    label="Email"
                                    type="email"
                                    value={user?.email || ''}
                                    readOnly
                                />

                            </div>

                            {isGoogleAccount ? (
                                <p className="wd-form-hint">
                                    Your email address is managed by Google.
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
                                Change email address
                            </Button>
                            )}

                            {emailSuccess && (
                                <div
                                    className="status-banner status-banner--success"
                                    role="status"
                                >
                                    {emailSuccess}
                                </div>
                            )}

                            {!isGoogleAccount && user?.pendingEmail && (
                                <div
                                    className="status-banner status-banner--info"
                                    role="status"
                                >
                                    Pending verification for{' '}
                                    <strong>
                                        {user.pendingEmail}
                                    </strong>.
                                </div>
                            )}

                        </form>

                    </Card>

                    {/* Notifications */}

                    <Card className="wd-card">

                        <CardHeading
                            title="Notifications"
                            description="Choose where WatchDog reminds you."
                        />

                        <div className="profile-notification-grid">

                            <div className="profile-notification-setting">

                                <div>
                                    <strong>Email reminders</strong>

                                    <p>
                                        Sent to your email address
                                    </p>
                                </div>

                                <Toggle
                                    label="Email reminders"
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
                                Select Save changes above to save
                                your notification preferences.
                            </p>
                        )}

                    </Card>

                    {/* Password */}

                    {isGoogleAccount ? (
                        <Card className="wd-card">
                            <CardHeading
                                title="Account security"
                                description="Connected with Google"
                            />
                            <p className="wd-form-hint">
                                Your password is managed by your Google account.
                            </p>
                        </Card>
                    ) : (
                        <Card className="wd-card">

                        <CardHeading
                            title="Password"
                            description="Manage your account password."
                            action={
                                <Button
                                    variant="outline"
                                    onClick={() => {
                                        setPasswordError('');
                                        setPasswordSuccess('');
                                        setIsPasswordOpen(true);
                                    }}
                                >
                                    Change password
                                </Button>
                            }
                        />

                        {passwordSuccess && (
                            <div
                                className="status-banner status-banner--success"
                                role="status"
                            >
                                {passwordSuccess}
                            </div>
                        )}

                    </Card>
                    )}

                </div>

            </div>

            {/* Password modal */}

            <Modal
                isOpen={!isGoogleAccount && isPasswordOpen}
                onClose={closePasswordModal}
                title="Change password"
            >

                <form
                    className="wd-form"
                    onSubmit={handlePasswordSubmit}
                    noValidate
                >

                    <p className="wd-form-hint">
                        Use at least {MIN_PASSWORD_LENGTH} characters.
                    </p>

                    {passwordError && (
                        <Error message={passwordError} />
                    )}

                    <Input
                        id="current-password"
                        label="Current password"
                        type="password"
                        value={currentPassword}
                        onChange={e =>
                            setCurrentPassword(e.target.value)
                        }
                        autoComplete="current-password"
                        disabled={passwordLoading}
                        required
                    />

                    <Input
                        id="new-password"
                        label="New password"
                        type="password"
                        value={newPassword}
                        onChange={e =>
                            setNewPassword(e.target.value)
                        }
                        autoComplete="new-password"
                        disabled={passwordLoading}
                        required
                    />

                    <Input
                        id="confirm-new-password"
                        label="Repeat new password"
                        type="password"
                        value={confirmNewPassword}
                        onChange={e =>
                            setConfirmNewPassword(e.target.value)
                        }
                        autoComplete="new-password"
                        disabled={passwordLoading}
                        required
                    />

                    <div className="wd-form-actions">

                        <Button
                            variant="outline"
                            onClick={closePasswordModal}
                            disabled={passwordLoading}
                        >
                            Cancel
                        </Button>

                        <Button
                            type="submit"
                            disabled={passwordLoading}
                        >
                            {passwordLoading
                                ? 'Updating...'
                                : 'Update password'}
                        </Button>

                    </div>

                </form>

            </Modal>

            {/* Email modal */}

            <Modal
                isOpen={!isGoogleAccount && isEmailOpen}
                onClose={closeEmailModal}
                title="Change email address"
            >

                <form
                    className="wd-form"
                    onSubmit={handleEmailChangeSubmit}
                    noValidate
                >

                    <p className="wd-form-hint">
                        Your new email address must be verified.
                    </p>

                    {emailError && (
                        <Error message={emailError} />
                    )}

                    <Input
                        id="new-email"
                        label="New email address"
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
                        label="Current password"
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
                            Cancel
                        </Button>

                        <Button
                            type="submit"
                            disabled={emailLoading}
                        >
                            {emailLoading
                                ? 'Sending...'
                                : 'Request email change'}
                        </Button>

                    </div>

                </form>

            </Modal>

        </section>
    );
}
