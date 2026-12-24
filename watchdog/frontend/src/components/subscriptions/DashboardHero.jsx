import React from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency } from '../../utils/subscriptions.utils.js';
import greenCapDog from '../../assets/watchdog/green-cap-dog.png';

export default function DashboardHero({ summary }) {
    const { t } = useTranslation();
    const total = summary?.totalExpectedILS;

    return (
        <section className="dashboard-hero">
            <div className="dashboard-hero-visual">
                <img
                    src={greenCapDog}
                    alt={t("dashboard.mascot")}
                    className="dashboard-mascot"
                />
            </div>

            <div className="dashboard-hero-content">
                <p className="dashboard-hero-label">
                    {t("dashboard.expectedThisMonth")}
                </p>

                <h1 className="dashboard-hero-amount">
                    {formatCurrency(total, 'ILS')}
                </h1>
            </div>
        </section>
    );
}
