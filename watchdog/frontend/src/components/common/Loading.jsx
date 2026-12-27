import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import React from 'react';

export default function Loading({
    message = 'Loading...'
}) {
    const { t } = useTranslation();
    return (
        <div className="loading" role="status">
            <div className="loading-spinner" />
            <p>{localizeMessage(message, t)}</p>
        </div>
    );
}