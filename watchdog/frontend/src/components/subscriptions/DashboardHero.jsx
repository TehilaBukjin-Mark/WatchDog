import { useTranslation } from 'react-i18next';

import React from 'react';
import { CreditCard, Sparkles } from 'lucide-react';
import { formatCurrency } from '../../utils/subscriptions.utils.js';
import detectiveDog from '../../assets/watchdog/detective-dog.png';

export default function DashboardHero({ summary }) {
    const { t } = useTranslation();
    const counts = summary?.counts ?? {};
    const total = summary?.totalExpectedILS;

    return (
        <section className="dashboard-hero">
            <div className="dashboard-hero-visual">
                <img
                    src={detectiveDog}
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

                <div className="dashboard-hero-pills">
                    <span className="dashboard-pill">
                        <CreditCard size={16} />
                        <strong>{counts.active ?? 0}</strong>
                        {t("dashboard.activeSubscriptions")}
                    </span>

                    <span className="dashboard-pill">
                        <Sparkles size={16} />
                        <strong>{counts.introductory ?? 0}</strong>
                        {t("dashboard.introductoryOffers")}
                    </span>
                </div>
            </div>
        </section>
    );
}
