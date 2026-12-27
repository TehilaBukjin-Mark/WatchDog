import React, { useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
    CreditCard,
    ShieldCheck,
    Plus,
    Bell,
    UserRound,
    Package,
    X
} from 'lucide-react';

export default function FloatingNavigation({
    notificationsUnreadCount,
    onAddSubscription,
    onAddProduct
}) {
    const [isOpen, setIsOpen] = useState(false);
    const addRef = useRef(null);

    // Any click or keyboard focus outside the add menu closes it.
    useEffect(() => {
        if (!isOpen) return undefined;

        const handleOutside = (event) => {
            if (!addRef.current?.contains(event.target)) setIsOpen(false);
        };
        const handleKeyDown = (event) => {
            if (event.key === 'Escape') setIsOpen(false);
        };

        document.addEventListener('pointerdown', handleOutside);
        document.addEventListener('focusin', handleOutside);
        document.addEventListener('keydown', handleKeyDown);

        return () => {
            document.removeEventListener('pointerdown', handleOutside);
            document.removeEventListener('focusin', handleOutside);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [isOpen]);

    return (
        <nav className="floating-nav" aria-label="Main navigation">
            <NavLink
                to="/subscriptions"
                className="floating-nav-link"
                aria-label="Subscriptions"
            >
                <span className="floating-nav-icon"><CreditCard size={21} /></span>
                <span className="floating-nav-label">Subscriptions</span>
            </NavLink>

            <NavLink
                to="/products"
                className="floating-nav-link"
                aria-label="Products and warranties"
            >
                <span className="floating-nav-icon"><ShieldCheck size={22} /></span>
                <span className="floating-nav-label">Products</span>
            </NavLink>

            <div className="floating-add" ref={addRef}>
                {isOpen && (
                    <div className="floating-add-menu">
                        <button
                            type="button"
                            onClick={() => {
                                setIsOpen(false);
                                onAddSubscription();
                            }}
                        >
                            <CreditCard size={18} />
                            Add subscription
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setIsOpen(false);
                                onAddProduct();
                            }}
                        >
                            <Package size={18} />
                            Add product
                        </button>
                    </div>
                )}

                <button
                    type="button"
                    className="floating-add-button"
                    aria-label={isOpen ? 'Close add menu' : 'Add item'}
                    aria-expanded={isOpen}
                    onClick={() => setIsOpen(!isOpen)}
                >
                    <span className="floating-add-icon">
                        <svg
                            className="floating-bone"
                            viewBox="0 0 80 40"
                            aria-hidden="true"
                        >
                            <path
                                d="M19 10 H61
                                A9 9 0 1 1 76 20
                                A9 9 0 1 1 61 30
                                H19
                                A9 9 0 1 1 4 20
                                A9 9 0 1 1 19 10 Z"
                                fill="currentColor"
                            />
                        </svg>

                        <span className="floating-add-symbol">
                            {isOpen ? <X size={16} /> : <Plus size={16} />}
                        </span>
                    </span>
                    <span className="floating-nav-label">Add</span>
                </button>
            </div>

            <NavLink
                to="/notifications"
                className="floating-nav-link"
                aria-label={`Notifications (${notificationsUnreadCount || 0} unread)`}
            >
                <span className="floating-nav-icon">
                    <Bell size={21} />
                    {notificationsUnreadCount > 0 && (
                        <i className="floating-notification-dot" />
                    )}
                </span>
                <span className="floating-nav-label">Notifications</span>
            </NavLink>

            <NavLink
                to="/profile"
                className="floating-nav-link"
                aria-label="Profile"
            >
                <span className="floating-nav-icon"><UserRound size={21} /></span>
                <span className="floating-nav-label">Profile</span>
            </NavLink>
        </nav>
    );
}
