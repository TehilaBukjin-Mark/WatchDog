import { useTranslation } from 'react-i18next';
import React from 'react';
import { NavLink } from 'react-router-dom';

export default function Navigation() {
    const { t } = useTranslation();
    return (
        <nav className="navigation">
            <NavLink to="/subscriptions">
                {t("legacy.subscriptions", { defaultValue: "Subscriptions" })}
            </NavLink>

            <NavLink to="/products">
                {t("legacy.products", { defaultValue: "Products & Warranties" })}
            </NavLink>
        </nav>
    );
}