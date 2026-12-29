import React from 'react';
import { AlertTriangle, Check } from 'lucide-react';
import useAvatarImage from '../../hooks/useAvatarImage.js';
import '../../styles/dog-face.css';

// The WatchDog dog in a circle, with a small mark for what it came to say.
export default function DogFace({ tone = 'success' }) {
    const greenCapDog = useAvatarImage();
    const StatusIcon = tone === 'neutral' ? null : tone === 'danger' ? AlertTriangle : Check;

    return (
        <span className={`dog-face dog-face--${tone}`} aria-hidden="true">
            <span className="dog-face-picture">
                <img src={greenCapDog} alt="" />
            </span>
            {StatusIcon && (
                <span className="dog-face-status">
                    <StatusIcon strokeWidth={3.5} />
                </span>
            )}
        </span>
    );
}
