import React, { useEffect, useState } from 'react';
import DogLoading from './DogLoading.jsx';

// Long enough to see the dog look around, even when everything loads at once
const MINIMUM_TIME = 1600;
// Matches the leaving animation in dog-loading.css
const LEAVING_TIME = 350;

// Covers the screen when entering the main page, until the app is ready
export default function EntrySplash({ isReady }) {
    const [hasShownEnough, setHasShownEnough] = useState(false);
    const [isGone, setIsGone] = useState(false);
    const isLeaving = isReady && hasShownEnough;

    useEffect(() => {
        const timer = setTimeout(() => setHasShownEnough(true), MINIMUM_TIME);

        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (!isLeaving) return undefined;

        const timer = setTimeout(() => setIsGone(true), LEAVING_TIME);

        return () => clearTimeout(timer);
    }, [isLeaving]);

    if (isGone) return null;

    return (
        <div className={`entry-splash ${isLeaving ? 'is-leaving' : ''}`}>
            <DogLoading message="Sniffing out your subscriptions..." />
        </div>
    );
}
