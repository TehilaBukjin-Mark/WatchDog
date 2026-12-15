import { useEffect, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import {
    LayoutDashboard,
    CreditCard,
    Package,
    Bell,
    User,
    LogOut,
    ShieldCheck,
    Menu,
    X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { listNotifications } from '../../api/notifications.api';

const navItems = [
    { to: '/dashboard', label: 'לוח בקרה', icon: LayoutDashboard },
    { to: '/subscriptions', label: 'מנויים', icon: CreditCard },
    { to: '/products', label: 'מוצרים ואחריות', icon: Package },
    { to: '/notifications', label: 'התראות', icon: Bell },
    { to: '/profile', label: 'פרופיל והגדרות', icon: User },
];

export default function AppLayout({ children }) {
    const { user, logout } = useAuth();
    const location = useLocation();
    const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
    const [notificationsCount, setNotificationsCount] = useState(0);

    useEffect(() => {
        let active = true;
        (async () => {
            try {
                const res = await listNotifications();
                if (active) {
                    const count =
                        res?.meta?.totalCount ?? res?.data?.notifications?.length ?? 0;
                    setNotificationsCount(count);
                }
            } catch {
                // ignore badge fetch errors in layout
            }
        })();

        const handleCountUpdate = (event) => {
            if (typeof event?.detail?.count === 'number') {
                setNotificationsCount(event.detail.count);
            }
        };

        window.addEventListener('watchdog:notifications-updated', handleCountUpdate);
        return () => {
            active = false;
            window.removeEventListener('watchdog:notifications-updated', handleCountUpdate);
        };
    }, [location.pathname]);

    const userInitial = user?.name ? user.name.trim().charAt(0).toUpperCase() : 'W';

    return (
        <div dir="rtl" className="min-h-screen bg-slate-50 text-slate-900 flex">
            {/* Desktop Sidebar */}
            <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 lg:right-0 bg-white border-l border-slate-200/80 z-30">
                <div className="flex items-center gap-3 px-6 h-16 border-b border-slate-100">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-sm">
                        <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div>
                        <span className="font-bold text-lg tracking-tight text-slate-900">
                            WatchDog
                        </span>
                        <span className="block text-[11px] text-slate-400 -mt-1">
                            ניהול מנויים ואחריות
                        </span>
                    </div>
                </div>

                <nav className="flex-1 px-3 py-5 space-y-1">
                    {navItems.map((item) => {
                        const Icon = item.icon;
                        const isNotifications = item.to === '/notifications';
                        return (
                            <NavLink
                                key={item.to}
                                to={item.to}
                                className={({ isActive }) =>
                                    `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                                        isActive
                                            ? 'bg-blue-50 text-blue-700 font-semibold'
                                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                                    }`
                                }
                            >
                                <span className="flex items-center gap-3">
                                    <Icon className="w-5 h-5 shrink-0" />
                                    {item.label}
                                </span>
                                {isNotifications && notificationsCount > 0 && (
                                    <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-blue-600 text-[11px] font-bold text-white">
                                        {notificationsCount}
                                    </span>
                                )}
                            </NavLink>
                        );
                    })}
                </nav>

                <div className="p-4 border-t border-slate-100">
                    <div className="flex items-center gap-3 px-2 py-2 mb-2">
                        <div className="w-9 h-9 rounded-full bg-blue-100 text-blue-700 font-semibold flex items-center justify-center text-sm shrink-0">
                            {userInitial}
                        </div>
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-slate-900 truncate">
                                {user?.name || 'משתמש'}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{user?.email || ''}</p>
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={logout}
                        className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                        <LogOut className="w-4 h-4" />
                        התנתקות
                    </button>
                </div>
            </aside>

            {/* Mobile Sidebar Overlay */}
            {mobileMenuOpen && (
                <div className="fixed inset-0 z-40 lg:hidden flex">
                    <div
                        className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs"
                        onClick={() => setMobileMenuOpen(false)}
                    />
                    <aside className="relative w-72 max-w-xs bg-white h-full shadow-xl flex flex-col z-50">
                        <div className="flex items-center justify-between px-5 h-16 border-b border-slate-100">
                            <div className="flex items-center gap-2.5">
                                <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
                                    <ShieldCheck className="w-4 h-4" />
                                </div>
                                <span className="font-bold text-base text-slate-900">WatchDog</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => setMobileMenuOpen(false)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <nav className="flex-1 px-3 py-4 space-y-1">
                            {navItems.map((item) => {
                                const Icon = item.icon;
                                const isNotifications = item.to === '/notifications';
                                return (
                                    <NavLink
                                        key={item.to}
                                        to={item.to}
                                        onClick={() => setMobileMenuOpen(false)}
                                        className={({ isActive }) =>
                                            `flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium ${
                                                isActive
                                                    ? 'bg-blue-50 text-blue-700 font-semibold'
                                                    : 'text-slate-600 hover:bg-slate-50'
                                            }`
                                        }
                                    >
                                        <span className="flex items-center gap-3">
                                            <Icon className="w-5 h-5" />
                                            {item.label}
                                        </span>
                                        {isNotifications && notificationsCount > 0 && (
                                            <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-blue-600 text-[11px] font-bold text-white">
                                                {notificationsCount}
                                            </span>
                                        )}
                                    </NavLink>
                                );
                            })}
                        </nav>
                        <div className="p-4 border-t border-slate-100">
                            <button
                                type="button"
                                onClick={logout}
                                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-red-600 hover:bg-red-50"
                            >
                                <LogOut className="w-4 h-4" />
                                התנתקות
                            </button>
                        </div>
                    </aside>
                </div>
            )}

            {/* Main Content Area */}
            <div className="flex-1 lg:pr-64 flex flex-col min-w-0">
                <header className="sticky top-0 z-20 h-16 bg-white/80 backdrop-blur-md border-b border-slate-200/70 px-4 sm:px-8 flex items-center justify-between">
                    <button
                        type="button"
                        onClick={() => setMobileMenuOpen(true)}
                        className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-slate-100"
                        aria-label="פתח תפריט"
                    >
                        <Menu className="w-5 h-5" />
                    </button>

                    <div className="hidden lg:block" />

                    <div className="flex items-center gap-3">
                        <Link
                            to="/notifications"
                            className="relative p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
                            title="מרכז התראות"
                            aria-label="מרכז התראות"
                        >
                            <Bell className="w-5 h-5" />
                            {notificationsCount > 0 && (
                                <span className="absolute -top-0.5 -left-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                                    {notificationsCount}
                                </span>
                            )}
                        </Link>
                        <NavLink
                            to="/profile"
                            className="flex items-center gap-2.5 py-1.5 px-2.5 rounded-xl hover:bg-slate-100 transition-colors"
                        >
                            <div className="w-8 h-8 rounded-full bg-blue-600 text-white font-semibold flex items-center justify-center text-xs">
                                {userInitial}
                            </div>
                            <span className="hidden sm:inline text-sm font-medium text-slate-700">
                                {user?.name || 'הפרופיל שלי'}
                            </span>
                        </NavLink>
                    </div>
                </header>

                <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-8">
                    {children}
                </main>
            </div>
        </div>
    );
}