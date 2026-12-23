import React from 'react';
import SectionHeading from '../common/SectionHeading';

export default function NotificationGroup({
    title,
    icon,
    count,
    children,
}) {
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
                        No notifications in this category.
                    </p>
                )}
            </div>
        </section>
    );
}
