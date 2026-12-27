import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
    TIMELINE_DAYS,
    buildTimeline,
    formatCurrency,
    formatDaysUntil,
    formatShortDate
} from '../../utils/subscriptions.utils.js';
import useAvatarImage from '../../hooks/useAvatarImage.js';

const FIRST_WALK_DELAY = 900;
const FIRST_WALK_STAY = 3600;

const getPosition = (day) => `${(day / TIMELINE_DAYS) * 100}%`;

function getStopLabel({ day, date, events }) {
    const name = day === 0 ? `Today, ${formatShortDate(date)}` : formatShortDate(date);
    if (events.length === 0) return `${name}: nothing due`;
    return `${name}: ${events.map((event) => event.label).join(', ')}`;
}

export default function ComingUpTimeline({ subscriptions = [], onViewDetails }) {
    const greenCapDog = useAvatarImage();
    const stops = useMemo(() => buildTimeline(subscriptions), [subscriptions]);
    const firstStopDay = stops.find((stop) => stop.day > 0)?.day;

    // The details of one day are open at a time; today is the default.
    const [selectedDay, setSelectedDay] = useState(0);
    const selectedIndex = Math.max(0, stops.findIndex((stop) => stop.day === selectedDay));
    const selected = stops[selectedIndex];

    const [dog, setDog] = useState({ day: 0, isWalking: false, facesBack: false, seconds: 0 });
    const hasInteractedRef = useRef(false);

    const walkTo = (day) => {
        setDog((current) => {
            if (current.day === day) return current;

            return {
                day,
                isWalking: true,
                facesBack: day < current.day,
                seconds: Math.min(2.4, 0.6 + Math.abs(day - current.day) * 0.13)
            };
        });
    };

    const select = (day) => {
        hasInteractedRef.current = true;
        setSelectedDay(day);
        walkTo(day);
    };

    // The dog checks the nearest date once, then returns to today.
    useEffect(() => {
        if (firstStopDay === undefined || hasInteractedRef.current ||
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

        const walkIfIdle = (day) => {
            if (!hasInteractedRef.current) walkTo(day);
        };
        const timers = [
            setTimeout(() => walkIfIdle(firstStopDay), FIRST_WALK_DELAY),
            setTimeout(() => walkIfIdle(0), FIRST_WALK_DELAY + FIRST_WALK_STAY)
        ];
        return () => timers.forEach(clearTimeout);
    }, [firstStopDay]);

    // The open day may disappear after a subscription is changed or removed.
    useEffect(() => {
        if (selected.day !== selectedDay) {
            setSelectedDay(0);
            walkTo(0);
        }
    }, [selected.day, selectedDay]);

    return (
        <section className="coming-up" aria-labelledby="coming-up-title">
            <div className="coming-up-heading">
                <h2 id="coming-up-title">Coming up</h2>
                <p>Next 3 weeks</p>

                {stops.length > 1 && (
                    <div className="coming-up-steps">
                        <button
                            type="button"
                            aria-label="Previous date"
                            disabled={selectedIndex === 0}
                            onClick={() => select(stops[selectedIndex - 1].day)}
                        >
                            <ChevronLeft size={18} />
                        </button>
                        <button
                            type="button"
                            aria-label="Next date"
                            disabled={selectedIndex === stops.length - 1}
                            onClick={() => select(stops[selectedIndex + 1].day)}
                        >
                            <ChevronRight size={18} />
                        </button>
                    </div>
                )}
            </div>

            <div className="coming-up-track">
                <span
                    className={[
                        'coming-up-dog',
                        dog.isWalking ? 'is-walking' : '',
                        dog.facesBack ? 'faces-back' : ''
                    ].filter(Boolean).join(' ')}
                    style={{
                        '--dog-position': getPosition(dog.day),
                        transitionDuration: `${dog.seconds}s`
                    }}
                    onTransitionEnd={(event) => {
                        if (event.propertyName === 'left') {
                            setDog((current) => ({
                                ...current,
                                isWalking: false,
                                facesBack: false
                            }));
                        }
                    }}
                >
                    <img src={greenCapDog} alt="" />
                </span>

                {stops.map((stop) => (
                    <button
                        key={stop.day}
                        type="button"
                        className={`coming-up-marker ${stop.events.length === 0 ? 'is-empty' : ''}`.trim()}
                        style={{ left: getPosition(stop.day) }}
                        title={formatShortDate(stop.date)}
                        aria-label={getStopLabel(stop)}
                        aria-pressed={stop === selected}
                        onClick={() => select(stop === selected ? 0 : stop.day)}
                    />
                ))}
            </div>

            <div
                key={selected.day}
                className="coming-up-details"
                style={{ '--details-position': getPosition(selected.day) }}
                aria-live="polite"
            >
                <p className={`coming-up-date ${selected.day === 0 ? 'is-today' : ''}`.trim()}>
                    <strong>{selected.day === 0 ? 'Today' : formatShortDate(selected.date)}</strong>
                    {' · '}
                    {selected.day === 0
                        ? formatShortDate(selected.date)
                        : formatDaysUntil(selected.day)}
                </p>

                {selected.events.length === 0 && (
                    <p className="coming-up-nothing">Nothing due</p>
                )}

                {selected.events.map(({ subscription, label, amount, currency }) => (
                    <button
                        key={subscription._id ?? subscription.id}
                        type="button"
                        className="coming-up-event"
                        onClick={() => onViewDetails(subscription)}
                    >
                        <strong>{label}</strong>
                        {amount > 0 && (
                            <>
                                {' '}
                                <span>{formatCurrency(amount, currency)}</span>
                            </>
                        )}
                    </button>
                ))}
            </div>
        </section>
    );
}
