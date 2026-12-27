import React from 'react';
import PageHeader from './PageHeader.jsx';
import useAvatarImage from '../../hooks/useAvatarImage.js';

export default function WatchDogPageHeader(props) {
    const avatarImage = useAvatarImage();

    return <PageHeader {...props} illustration={avatarImage} />;
}
