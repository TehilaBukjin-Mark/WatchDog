import React, { useState } from 'react';
import Modal from '../common/Modal.jsx';
import UserAvatar from '../common/UserAvatar.jsx';
import { AVATARS, getAvatar } from '../../constants/avatars.constants.js';
import useAuth from '../../hooks/useAuth.js';
import * as userApi from '../../api/user.api.js';

export default function AvatarPickerModal({ onClose }) {
    const { user, updateUserState } = useAuth();
    const [selected, setSelected] = useState(getAvatar(user?.avatarId).id);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const handleSave = async () => {
        setSaving(true);
        setError('');

        try {
            const response = await userApi.updateProfile({
                avatarId: selected
            });

            const updated = response?.data?.user ?? response?.data;

            if (updated?.avatarId !== selected) {
                throw new Error('Invalid avatar response');
            }

            updateUserState({ avatarId: updated.avatarId });
            onClose();
        } catch (err) {
            setError(err?.error?.message || err?.message || 'Could not save avatar.');
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={() => !saving && onClose()}
            title="Choose your WatchDog"
            showPaw
        >
            <div className="avatar-picker-grid">
                {AVATARS.map((avatar) => (
                    <button
                        key={avatar.id}
                        type="button"
                        className={`avatar-option${selected === avatar.id ? ' selected' : ''}`}
                        aria-pressed={selected === avatar.id}
                        disabled={saving}
                        onClick={() => setSelected(avatar.id)}
                    >
                        <UserAvatar avatarId={avatar.id} size={100} />
                        <span>{avatar.name}</span>
                    </button>
                ))}
            </div>

            {error && <p role="alert">{error}</p>}

            <button
                type="button"
                className="avatar-save-button"
                disabled={saving}
                onClick={handleSave}
            >
                {saving ? 'Saving...' : 'Save avatar'}
            </button>
        </Modal>
    );
}