import React from 'react';
import { useTranslation } from 'react-i18next';
import { localizeMessage } from '../../i18n/messages.js';
import useAvatarImage from '../../hooks/useAvatarImage.js';
import '../../styles/dog-loading.css';

// The WatchDog dog looking through its magnifying glass while the app loads
export default function DogLoading({ message = 'Loading...' }) {
    const { t } = useTranslation();
    const detectiveDog = useAvatarImage();
    return (
        <div className="dog-loading" role="status">
            <div className="dog-loading-scene" aria-hidden="true">
                <div className="dog-loading-dog">
                    <img src={detectiveDog} alt="" />
                    <span className="dog-loading-lens" />
                </div>
            </div>
            <p>{localizeMessage(message, t)}</p>
        </div>
    );
}
