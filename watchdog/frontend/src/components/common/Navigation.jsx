import React from 'react';
import { NavLink } from 'react-router-dom';

export default function Navigation() {
    return (
        <nav className="navigation">
            <NavLink to="/subscriptions">
                Subscriptions
            </NavLink>

            <NavLink to="/products">
                Products & Warranties
            </NavLink>
        </nav>
    );
}