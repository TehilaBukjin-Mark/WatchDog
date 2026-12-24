import React from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import greenCapDog from '../../assets/watchdog/green-cap-dog.png';
import '../../styles/dog-face.css';

// The WatchDog dog in a circle, with a small mark for what it came to say.
export default function DogFace({ tone = 'success' }) {
    const StatusIcon = tone === 'danger' ? AlertTriangle : Check;

    return (
        <span className={`dog-face dog-face--${tone}`} aria-hidden="true">
            <span className="dog-face-picture">
                <img src={greenCapDog} alt="" />
            </span>
            <span className="dog-face-status">
                <StatusIcon strokeWidth={3.5} />
            </span>
        </span>
    );
}
