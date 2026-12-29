import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getApiErrorMessage } from '../../utils/api-error.utils.js';
import { localizeMessage } from '../../i18n/messages.js';
import Modal from '../common/Modal.jsx';
import Button from '../common/Button.jsx';
import FormDialogHeading from '../common/FormDialogHeading.jsx';
import '../../styles/confirm-dialog.css';
import UserAvatar from '../common/UserAvatar.jsx';
import { AVATARS, getAvatar } from '../../constants/avatars.constants.js';
import useAuth from '../../hooks/useAuth.js';
import * as userApi from '../../api/user.api.js';

export default function AvatarPickerModal({ onClose }) {
    const { user, updateUserState } = useAuth();
    const { t } = useTranslation();

    const currentAvatarId = getAvatar(user?.avatarId).id;
    const [selected, setSelected] = useState(currentAvatarId);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');

    const handleClose = () => {
        if (!saving) onClose();
    };

    const handleSave = async () => {
        if (saving || selected === currentAvatarId) return;

        setSaving(true);
        setError('');

        try {
            const response = await userApi.updateProfile({
                avatarId: selected,
            });

            const updated = response?.data?.user ?? response?.data;

            if (updated?.avatarId !== selected) {
                throw new Error('Invalid avatar response');
            }

            updateUserState({ avatarId: updated.avatarId });
            onClose();
        } catch (err) {
            setError(
                getApiErrorMessage(err, 'Could not save avatar.')
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <Modal
            isOpen
            onClose={handleClose}
            title={t("avatar.choose")}
            closeDisabled={saving}
            header={<FormDialogHeading title={t("avatar.choose")} showDog={false} />}
            className="form-dialog confirm-dialog avatar-dialog"
            size="lg"
        >
            <div className="avatar-picker" aria-busy={saving}>
                <div className="avatar-picker-grid">
                    {AVATARS.map((avatar) => (
                        <button
                            key={avatar.id}
                            type="button"
                            className={`avatar-option${selected === avatar.id ? ' selected' : ''}`}
                            aria-label={t(`avatar.names.${avatar.id}`, { defaultValue: avatar.name })}
                            aria-pressed={selected === avatar.id}
                            disabled={saving}
                            onClick={() => {
                                setSelected(avatar.id);
                                setError('');
                            }}
                        >
                            <UserAvatar avatarId={avatar.id} size={160} alt="" />
                        </button>
                    ))}
                </div>

                {error && <p className="error" role="alert">{localizeMessage(error, t)}</p>}

                <div className="form-dialog-actions">
                    <Button
                        type="button"
                        variant="secondary"
                        disabled={saving}
                        onClick={handleClose}
                    >
                        {t("common.cancel")}
                    </Button>

                    <Button
                        type="button"
                        className="form-dialog-submit form-dialog-submit--plain"
                        disabled={saving || selected === currentAvatarId}
                        onClick={handleSave}
                    >
                        {saving ? t("avatar.saving") : t("avatar.save")}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
