import React from 'react';
import { useTranslation } from 'react-i18next';
import SectionHeading from '../common/SectionHeading';

export default function NotificationGroup({
    title,
    icon,
    count,
    children,
}) {
    const { t } = useTranslation();
    return (
        <section className="wd-notification-group">
            <SectionHeading
                title={title}
                icon={icon}
                count={count}
            />

            <div className="wd-notification-list">
                {count > 0 ? children : (
                    <p className="wd-notification-group-empty">
                        {t("notifications.emptyCategory")}
                    </p>
                )}
            </div>
        </section>
    );
}
