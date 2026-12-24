
import React, { useState } from 'react';
import {
    Play,
    Music2,
    Cloud,
    Layers,
    Dumbbell,
    Gamepad2,
    Newspaper,
    CreditCard
} from 'lucide-react';
import {
    getBrandDomain,
    getBrandLogoUrl
} from '../../api/brandfetch.api.js';

const categoryIcons = {
    Streaming: Play,
    Music: Music2,
    Cloud: Cloud,
    Software: Layers,
    Fitness: Dumbbell,
    Gaming: Gamepad2,
    News: Newspaper,
    Other: CreditCard
};

export default function BrandLogo({
    icon = null,
    category = 'Other',
    size = 24,
    className = ''
}) {
    const [failedUrl, setFailedUrl] = useState(null);

    const domain = getBrandDomain(icon);
    const logoUrl = getBrandLogoUrl(domain);
    const FallbackIcon = categoryIcons[category] || CreditCard;

    if (!logoUrl || failedUrl === logoUrl) {
        return (
            <FallbackIcon
                size={size}
                className={className}
                aria-hidden="true"
            />
        );
    }

    return (
        <img
            key={logoUrl}
            src={logoUrl}
            alt=""
            width={size}
            height={size}
            className={className}
            style={{
                objectFit: 'contain',
                borderRadius: '4px',
                flexShrink: 0
            }}
            onError={() => setFailedUrl(logoUrl)}
        />
    );
}
