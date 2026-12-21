import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Button from '../../components/common/Button.jsx';
import { Input } from '../../components/common/FormControls.jsx';
import Error from '../../components/common/Error.jsx';
import Loading from '../../components/common/Loading.jsx';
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

export default function ProfilePage() {
    const { user, logout, updateUserState } = useAuth();
    const navigate = useNavigate();

    // profile details form state
    const [name, setName] = useState(user?.name || '');
    const [emailNotificationsEnabled, setEmailNotificationsEnabled] = useState(
        user?.emailNotificationsEnabled ?? true
    );
    const [profileLoading, setProfileLoading] = useState(false);
    const [profileError, setProfileError] = useState('');
    const [profileSuccess, setProfileSuccess] = useState('');

    // change password form state
    const [currentPassword, setCurrentPassword] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [passwordLoading, setPasswordLoading] = useState(false);
    const [passwordError, setPasswordError] = useState('');
    const [passwordSuccess, setPasswordSuccess] = useState('');

    // request email change form state
    const [newEmail, setNewEmail] = useState('');
    const [emailChangePassword, setEmailChangePassword] = useState('');
    const [emailLoading, setEmailLoading] = useState(false);
    const [emailError, setEmailError] = useState('');
    const [emailSuccess, setEmailSuccess] = useState('');

    // sync form fields if user context updates (e.g. after email verification)
    useEffect(() => {
        if (user) {
            setName(user.name || '');
            setEmailNotificationsEnabled(user.emailNotificationsEnabled ?? true);
        }
    }, [user]);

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
            // update local auth state only after server confirms
            const updatedUser = response?.data?.user ?? response?.data;

            if (!updatedUser?._id && !updatedUser?.email) {
                throw new Error('Invalid profile response');
            }

            updateUserState(updatedUser);
            setProfileSuccess(response?.message || 'Profile updated successfully.');
        } catch (err) {
            setProfileError(getApiErrorMessage(err, 'Failed to update profile.'));
        } finally {
            setProfileLoading(false);
        }
    };

    const handlePasswordSubmit = async (event) => {
        event.preventDefault();
        setPasswordError('');
        setPasswordSuccess('');

        if (!currentPassword) {
            setPasswordError('Current password is required.');
            return;
        }
        if (newPassword.length < MIN_PASSWORD_LENGTH) {
            setPasswordError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
            return;
        }
        if (newPassword === currentPassword) {
            setPasswordError('New password must be different from the current password.');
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
            setPasswordSuccess(response?.message || 'Password updated successfully.');
            setCurrentPassword('');
            setNewPassword('');
            setConfirmNewPassword('');
        } catch (err) {
            setPasswordError(getApiErrorMessage(err, 'Failed to update password.'));
        } finally {
            setPasswordLoading(false);
        }
    };

    const handleEmailChangeSubmit = async (event) => {
        event.preventDefault();
        setEmailError('');
        setEmailSuccess('');

        if (!isValidEmail(newEmail)) {
            setEmailError('Please enter a valid new email address.');
            return;
        }
        if (newEmail.trim().toLowerCase() === user?.email?.toLowerCase()) {
            setEmailError('New email must be different from your current email.');
            return;
        }
        if (!emailChangePassword) {
            setEmailError('Current password is required to change your email.');
            return;
        }

        setEmailLoading(true);
        try {
            const response = await userApi.requestEmailChange({
                newEmail: newEmail.trim(),
                currentPassword: emailChangePassword
            });
            const pendingEmail = response?.data?.pendingEmail || newEmail.trim();
            updateUserState({ pendingEmail });
            setEmailSuccess(
                response?.message || 'Verification email sent to the new address.'
            );
            setNewEmail('');
            setEmailChangePassword('');
        } catch (err) {
            setEmailError(getApiErrorMessage(err, 'Failed to request email change.'));
        } finally {
            setEmailLoading(false);
        }
    };

    const handleLogout = () => {
        logout();
        navigate('/login', { replace: true });
    };

    return (
        <main className="profile-page">
            <div className="profile-header">
                <div>
                    <h1>Profile Settings</h1>
                    <p className="auth-subtitle">
                        Signed in as <strong>{user?.email}</strong>
                    </p>
                </div>
                <Button variant="secondary" onClick={handleLogout}>
                    Log Out
                </Button>
            </div>

            {user?.pendingEmail && (
                <div className="status-banner status-banner--info" role="status">
                    Pending email change to <strong>{user.pendingEmail}</strong>. Please check
                    your inbox to verify the new address.
                </div>
            )}

            {/* Section 1: Name & Email Notification Preferences */}
            <section className="profile-section">
                <h2>Account Details</h2>
                {profileError && <Error message={profileError} />}
                {profileSuccess && (
                    <div className="status-banner status-banner--success" role="status">
                        {profileSuccess}
                    </div>
                )}
                {profileLoading && <Loading message="Saving changes..." />}

                <form className="auth-form" onSubmit={handleProfileSubmit} noValidate>
                    <Input
                        id="profile-name"
                        label="Full Name"
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        disabled={profileLoading}
                        required
                    />

                    <label className="checkbox-control" htmlFor="profile-email-notifications">
                        <input
                            id="profile-email-notifications"
                            type="checkbox"
                            checked={emailNotificationsEnabled}
                            onChange={(e) => setEmailNotificationsEnabled(e.target.checked)}
                            disabled={profileLoading}
                        />
                        <span>Receive email notifications for upcoming bills and warranties</span>
                    </label>

                    <Button type="submit" disabled={profileLoading}>
                        {profileLoading ? 'Saving...' : 'Save Changes'}
                    </Button>
                </form>
            </section>

            {/* Section 2: Change Password */}
            <section className="profile-section">
                <h2>Change Password</h2>
                {passwordError && <Error message={passwordError} />}
                {passwordSuccess && (
                    <div className="status-banner status-banner--success" role="status">
                        {passwordSuccess}
                    </div>
                )}
                {passwordLoading && <Loading message="Updating password..." />}

                <form className="auth-form" onSubmit={handlePasswordSubmit} noValidate>
                    <Input
                        id="current-password"
                        label="Current Password"
                        type="password"
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        autoComplete="current-password"
                        disabled={passwordLoading}
                        required
                    />

                    <Input
                        id="new-password"
                        label="New Password"
                        type="password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        autoComplete="new-password"
                        disabled={passwordLoading}
                        required
                    />

                    <Input
                        id="confirm-new-password"
                        label="Confirm New Password"
                        type="password"
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        autoComplete="new-password"
                        disabled={passwordLoading}
                        required
                    />

                    <Button type="submit" disabled={passwordLoading}>
                        {passwordLoading ? 'Updating...' : 'Update Password'}
                    </Button>
                </form>
            </section>

            {/* Section 3: Request Email Change */}
            <section className="profile-section">
                <h2>Change Email Address</h2>
                {emailError && <Error message={emailError} />}
                {emailSuccess && (
                    <div className="status-banner status-banner--success" role="status">
                        {emailSuccess}
                    </div>
                )}
                {emailLoading && <Loading message="Sending verification email..." />}

                <form className="auth-form" onSubmit={handleEmailChangeSubmit} noValidate>
                    <Input
                        id="new-email"
                        label="New Email Address"
                        type="email"
                        value={newEmail}
                        onChange={(e) => setNewEmail(e.target.value)}
                        autoComplete="email"
                        disabled={emailLoading}
                        required
                    />

                    <Input
                        id="email-change-password"
                        label="Current Password"
                        type="password"
                        value={emailChangePassword}
                        onChange={(e) => setEmailChangePassword(e.target.value)}
                        autoComplete="current-password"
                        disabled={emailLoading}
                        required
                    />

                    <Button type="submit" disabled={emailLoading}>
                        {emailLoading ? 'Sending...' : 'Request Email Change'}
                    </Button>
                </form>
            </section>
        </main>
    );
}