import React from 'react';
import { PanelLeft } from 'lucide-react';

export default function Header({
    title = 'WatchDog',
    navigation,
    children
}) {
    return (
        <header className="header">
            <div className="header-inner">
                <div className="header-brand">
                    <PanelLeft size={20} />
                    <h1>{title}</h1>
                </div>

                {navigation}

                <div className="header-actions">
                    {children}
                </div>
            </div>
        </header>
    );
}