import React from 'react';
import { getAvatar } from '../../constants/avatars.constants.js';

export default function UserAvatar({
    avatarId,
    className = '',
    size = 40,
    alt
}) {
    const avatar = getAvatar(avatarId);

    return (
        <img
            src={avatar.image}
            alt={alt ?? avatar.name}
            className={className}
            width={size}
            height={size}
            style={{ objectFit: 'contain' }}
        />
    );
}
