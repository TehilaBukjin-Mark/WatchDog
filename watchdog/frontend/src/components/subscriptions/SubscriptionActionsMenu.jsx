import { useTranslation } from 'react-i18next';
import React, {
    useEffect,
    useLayoutEffect,
    useRef,
    useState
} from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import IconButton from '../common/IconButton.jsx';

export default function SubscriptionActionsMenu({
    name,
    disabled,
    children
}) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const triggerRef = useRef(null);
    const menuRef = useRef(null);

    useLayoutEffect(() => {
        if (!open) return;

        const trigger = triggerRef.current;
        const menu = menuRef.current;

        if (!trigger || !menu) return;

        const updatePosition = () => {
            const gap = 5;
            const margin = 8;

            menu.style.maxHeight = 'none';

            const anchor = trigger.getBoundingClientRect();
            const bounds = menu.getBoundingClientRect();

            const anchorTop = Math.max(
                margin,
                Math.min(anchor.top, window.innerHeight - margin)
            );

            const anchorBottom = Math.max(
                margin,
                Math.min(anchor.bottom, window.innerHeight - margin)
            );

            const spaceBelow =
                window.innerHeight - anchorBottom - gap - margin;

            const spaceAbove =
                anchorTop - gap - margin;

            const openBelow =
                spaceBelow >= bounds.height ||
                spaceBelow >= spaceAbove;

            const availableHeight = Math.max(
                0,
                openBelow ? spaceBelow : spaceAbove
            );

            const height = Math.min(
                bounds.height,
                availableHeight
            );

            const left = Math.max(
                margin,
                Math.min(
                    anchor.right - bounds.width,
                    window.innerWidth - bounds.width - margin
                )
            );

            const top = openBelow
                ? anchorBottom + gap
                : anchorTop - gap - height;

            Object.assign(menu.style, {
                left: `${left}px`,
                top: `${Math.max(margin, top)}px`,
                maxHeight: `${availableHeight}px`,
                visibility: 'visible'
            });
        };

        const handleScroll = (event) => {
            if (menu.contains(event.target)) return;
            updatePosition();
        };

        updatePosition();

        menu.querySelector('button:not(:disabled)')?.focus({
            preventScroll: true
        });

        window.addEventListener('scroll', handleScroll, true);

        return () => {
            window.removeEventListener('scroll', handleScroll, true);
        };
    }, [open]);

    useEffect(() => {
        if (!open) return;

        const handleOutsideClick = (event) => {
            if (
                !triggerRef.current?.contains(event.target) &&
                !menuRef.current?.contains(event.target)
            ) {
                setOpen(false);
            }
        };

        const handleEscape = (event) => {
            if (event.key !== 'Escape') return;

            setOpen(false);
            triggerRef.current?.focus();
        };


        const handleResize = () => setOpen(false);

        document.addEventListener(
            'click', handleOutsideClick, true
        );

        document.addEventListener(
            'keydown', handleEscape
        );


        window.addEventListener(
            'resize', handleResize
        );

        return () => {
            document.removeEventListener(
                'click', handleOutsideClick, true
            );

            document.removeEventListener(
                'keydown', handleEscape
            );


            window.removeEventListener(
                'resize', handleResize
            );
        };
    }, [open]);

    useEffect(() => {
        if (disabled) setOpen(false);
    }, [disabled]);

    return (
        <div className="dashboard-row-actions">
            <IconButton
                ref={triggerRef}
                className="dashboard-row-trigger"
                variant="muted"
                size="compact"
                label={t("subscriptions.actionsFor", { name })}
                aria-expanded={open}
                disabled={disabled}
                onClick={() => setOpen(value => !value)}
            >
                <MoreHorizontal />
            </IconButton>

            {open && createPortal(
                <div
                    ref={menuRef}
                    className="dashboard-row-menu dashboard-row-menu-portal"
                    style={{ visibility: 'hidden' }}
                    onClick={(event) => {
                        if (
                            event.target.closest(
                                'button:not(:disabled)'
                            )
                        ) {
                            setOpen(false);
                        }
                    }}
                >
                    {children}
                </div>,
                document.body
            )}
        </div>
    );
}