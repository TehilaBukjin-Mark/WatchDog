import { useTranslation } from 'react-i18next';
import React from 'react';
import { PieChart } from 'lucide-react';

import {
    buildCategoryChartData,
    formatCurrency
} from '../../utils/subscriptions.utils.js';

const categoryColors = [
    '#294D3E',
    '#63876C',
    '#A8B99A',
    '#FFF0D7',
    '#8C6745',
    '#52625C',
    '#D9DCC2',
    '#BC8954'
];

export default function CategoryBreakdown({
    subscriptions = [],
    onCategorySelect
}) {
    const { t } = useTranslation();
    const data = buildCategoryChartData(subscriptions);

    const total = data.reduce(
        (sum, item) => sum + item.amountILS,
        0
    );

    const radius = 57;
    const circumference = 2 * Math.PI * radius;

    let offset = 0;

    const segments = data.map((item, index) => {
        const length =
            (item.amountILS / total) * circumference;

        const segment = {
            ...item,
            color: categoryColors[index % categoryColors.length],
            length,
            offset
        };

        offset += length;

        return segment;
    });

    return (
        <article className="highlight-card highlight-breakdown">

            <div className="breakdown-header">
                <div>
                    <h3>{t("dashboard.spendingBreakdown")}</h3>
                    <p>{t("dashboard.monthlySpendingByCategory")}</p>
                </div>

                <PieChart size={20} />
            </div>

            {data.length > 0 ? (
                <div className="breakdown-content">

                    <div className="breakdown-chart">
                        <svg
                            viewBox="0 0 150 150"
                            role="img"
                            aria-label={t("dashboard.monthlySpendingByCategory")}
                        >
                            <circle
                                cx="75"
                                cy="75"
                                r={radius}
                                fill="none"
                                stroke="rgba(255,255,255,0.3)"
                                strokeWidth="17"
                            />

                            {segments.map(segment => (
                                <circle
                                    key={segment.category}
                                    cx="75"
                                    cy="75"
                                    r={radius}
                                    fill="none"
                                    stroke={segment.color}
                                    strokeWidth="17"
                                    strokeDasharray={
                                        `${Math.max(0, segment.length - 2)}
                                        ${circumference}`
                                    }
                                    strokeDashoffset={-segment.offset}
                                    transform="rotate(-90 75 75)"
                                />
                            ))}


                        </svg>
                    </div>

                    <div className="breakdown-legend">
                        {segments.map(segment => (
                            <button
                                key={segment.category}
                                type="button"
                                className="breakdown-legend-item"
                                onClick={() =>
                                    onCategorySelect?.(segment.category)
                                }
                            >
                                <span
                                    className="breakdown-dot"
                                    style={{
                                        background: segment.color
                                    }}
                                />

                                <span className="breakdown-category">
                                    <strong>{t(`categories.${segment.category}`, { defaultValue: segment.category })}</strong>

                                    <small>
                                        {segment.percentage.toFixed(1)}%
                                    </small>
                                </span>

                                <span className="breakdown-price">
                                    {formatCurrency(
                                        segment.amountILS,
                                        'ILS'
                                    )}
                                </span>
                            </button>
                        ))}
                    </div>
                </div>
            ) : (
                <div className="breakdown-empty">
                    <PieChart size={32} />
                    <p>{t("subscriptions.noSpending")}</p>
                    <small>
                        {t("subscriptions.expensesAppearHere")}
                    </small>
                </div>
            )}
        </article>
    );
}