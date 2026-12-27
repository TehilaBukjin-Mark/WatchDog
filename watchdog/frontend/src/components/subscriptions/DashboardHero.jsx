
import React from 'react';
import { formatCurrency } from '../../utils/subscriptions.utils.js';
import useAvatarImage from '../../hooks/useAvatarImage.js';

export default function DashboardHero({ summary }) {
    const greenCapDog = useAvatarImage();
    const total = summary?.totalExpectedILS;

    return (
        <section className="dashboard-hero">
            <div className="dashboard-hero-visual">
                <img
                    src={greenCapDog}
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
            </div>
        </section>
    );
}
