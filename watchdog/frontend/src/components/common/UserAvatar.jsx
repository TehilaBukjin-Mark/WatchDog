import React from 'react';
import { useTranslation } from 'react-i18next';
import { getAvatar } from '../../constants/avatars.constants.js';

export default function UserAvatar({
    avatarId,
    className = '',
    size = 40,
    alt
}) {
    const avatar = getAvatar(avatarId);
    const { t } = useTranslation();

    return (
        <img
            src={avatar.image}
            alt={alt ?? t(`avatar.names.${avatar.id}`, { defaultValue: avatar.name })}
            className={className}
            width={size}
            height={size}
            style={{ objectFit: 'contain' }}
        />
    );
}
