import React from 'react';
import { PieChart } from 'lucide-react';

import {
    buildCategoryChartData,
    formatCurrency
} from '../../utils/subscriptions.utils.js';

const categoryColors = [
    '#243A30',
    '#678A6C',
    '#FFF3DC',
    '#85501F',
    '#A8B99A',
    '#52625C',
    '#D9DCC2',
    '#5B7480'
];

export default function CategoryBreakdown({
    subscriptions = [],
    onCategorySelect
}) {
    const data = buildCategoryChartData(subscriptions);

    const total = data.reduce(
        (sum, item) => sum + item.amountILS,
        0
    );

    const month = new Intl.DateTimeFormat('en-US', {
        month: 'long',
        timeZone: 'UTC'
    }).format(new Date());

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
                <h3>Where {month} goes</h3>
                <p>By category</p>
            </div>

            {data.length > 0 ? (
                <div className="breakdown-content">

                    <div className="breakdown-chart">
                        <svg
                            viewBox="0 0 150 150"
                            role="img"
                            aria-label="Monthly spending by category"
                        >
                            <circle
                                cx="75"
                                cy="75"
                                r={radius}
                                fill="none"
                                stroke="rgba(255,255,255,0.3)"
                                strokeWidth="18"
                            />

                            {segments.map(segment => (
                                <circle
                                    key={segment.category}
                                    cx="75"
                                    cy="75"
                                    r={radius}
                                    fill="none"
                                    stroke={segment.color}
                                    strokeWidth="18"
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
                                    <strong>{segment.category}</strong>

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
                    <p>No spending this month</p>
                    <small>
                        Your subscription expenses will appear here.
                    </small>
                </div>
            )}
        </article>
    );
}