import { startTransition } from 'react';
import { useNavigate } from 'react-router-dom';
import useAuth from './useAuth.js';

export default function useLogoutRedirect() {
    const { logout } = useAuth();
    const navigate = useNavigate();

    return () => {
        // Keep session clearing and navigation in the same transition.
        startTransition(() => {
            logout();
            navigate('/login', {
                replace: true,
                state: null,
            });
        });
    };
}
