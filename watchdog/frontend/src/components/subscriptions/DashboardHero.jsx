
import React from 'react';
import { CreditCard, Sparkles } from 'lucide-react';
import { formatCurrency } from '../../utils/subscriptions.utils.js';
import detectiveDog from '../../assets/watchdog/detective-dog.png';

export default function DashboardHero({ summary }) {
    const counts = summary?.counts ?? {};
    const total = summary?.totalExpectedILS;

    return (
        <section className="dashboard-hero">
            <div className="dashboard-hero-visual">
                <img
                    src={detectiveDog}
                    alt="WatchDog detective mascot"
                    className="dashboard-mascot"
                />
            </div>

            <div className="dashboard-hero-content">
                <p className="dashboard-hero-label">
                    Expected this month
                </p>

                <h1 className="dashboard-hero-amount">
                    {formatCurrency(total, 'ILS')}
                </h1>

                <div className="dashboard-hero-pills">
                    <span className="dashboard-pill">
                        <CreditCard size={16} />
                        <strong>{counts.active ?? 0}</strong>
                        active subscriptions
                    </span>

                    <span className="dashboard-pill">
                        <Sparkles size={16} />
                        <strong>{counts.introductory ?? 0}</strong>
                        introductory offers
                    </span>
                </div>
            </div>
        </section>
    );
}
