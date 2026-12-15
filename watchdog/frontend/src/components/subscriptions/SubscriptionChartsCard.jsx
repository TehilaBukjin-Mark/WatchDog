import React, { useMemo } from 'react';
import { PieChart, BarChart3 } from 'lucide-react';
import {
    buildCategoryChartData,
    buildStatusChartData,
    formatCurrency
} from '../../utils/subscriptions.utils.js';

export default function SubscriptionChartsCard({ subscriptions }) {
    const categoryData = useMemo(
        () => buildCategoryChartData(subscriptions),
        [subscriptions]
    );
    const statusData = useMemo(
        () => buildStatusChartData(subscriptions),
        [subscriptions]
    );

    // Build SVG donut segments for category spending
    const donutSegments = useMemo(() => {
        const radius = 36;
        const circumference = 2 * Math.PI * radius;
        let offset = 0;

        return categoryData.map((item) => {
            const dash = (item.percentage / 100) * circumference;
            const segment = {
                ...item,
                radius,
                circumference,
                strokeDasharray: `${dash} ${circumference - dash}`,
                strokeDashoffset: -offset
            };
            offset += dash;
            return segment;
        });
    }, [categoryData]);

    if (subscriptions.length === 0) {
        return null;
    }

    return (
        <section className="sub-charts-grid" aria-label="Subscription Analytics">
            <div className="sub-chart-card">
                <div className="sub-chart-header">
                    <PieChart size={18} />
                    <h2>Monthly Spend by Category (ILS)</h2>
                </div>

                {categoryData.length === 0 ? (
                    <p className="sub-chart-empty">
                        No expected charges for the current month.
                    </p>
                ) : (
                    <div className="sub-chart-body">
                        <svg
                            className="sub-donut"
                            width="96"
                            height="96"
                            viewBox="0 0 96 96"
                            aria-hidden="true"
                        >
                            <circle
                                cx="48"
                                cy="48"
                                r="36"
                                fill="none"
                                stroke="#e6e4dc"
                                strokeWidth="12"
                            />
                            {donutSegments.map((seg) => (
                                <circle
                                    key={seg.category}
                                    cx="48"
                                    cy="48"
                                    r={seg.radius}
                                    fill="none"
                                    stroke={seg.color}
                                    strokeWidth="12"
                                    strokeDasharray={seg.strokeDasharray}
                                    strokeDashoffset={seg.strokeDashoffset}
                                    transform="rotate(-90 48 48)"
                                />
                            ))}
                        </svg>

                        <ul className="sub-chart-legend">
                            {categoryData.map((item) => (
                                <li key={item.category} className="sub-legend-row">
                                    <span
                                        className="sub-legend-dot"
                                        style={{ backgroundColor: item.color }}
                                    />
                                    <span className="sub-legend-label">{item.category}</span>
                                    <span className="sub-legend-value">
                                        {formatCurrency(item.amountILS, 'ILS')} ({item.percentage}%)
                                    </span>
                                </li>
                            ))}
                        </ul>
                    </div>
                )}
            </div>

            <div className="sub-chart-card">
                <div className="sub-chart-header">
                    <BarChart3 size={18} />
                    <h2>Subscriptions by Status</h2>
                </div>

                <div className="sub-status-bars">
                    {statusData.map((item) => (
                        <div key={item.status} className="sub-status-bar-row">
                            <div className="sub-status-bar-meta">
                                <span>{item.status}</span>
                                <strong>
                                    {item.count} ({item.percentage}%)
                                </strong>
                            </div>
                            <div className="sub-status-track">
                                <div
                                    className="sub-status-fill"
                                    style={{
                                        width: `${item.percentage}%`,
                                        backgroundColor: item.color
                                    }}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </section>
    );
}