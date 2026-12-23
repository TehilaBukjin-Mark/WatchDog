import { localizeMessage } from '../../i18n/messages.js';
import { useTranslation } from 'react-i18next';
import React from 'react';
import Button from './Button';

export default function Error({
    message = 'Something went wrong.',
    onRetry
}) {
    const { t } = useTranslation();
    return (
        <div className="error" role="alert">
            <p>{localizeMessage(message, t)}</p>

            {onRetry && (
                <Button onClick={onRetry}>
                    {t("feedback.retry", { defaultValue: "Try again" })}
                </Button>
            )}
        </div>
    );
}