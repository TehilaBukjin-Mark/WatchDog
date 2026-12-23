import { createRequire } from 'node:module';

const router = createRequire(import.meta.url)('react-router-dom');

export const {
    MemoryRouter,
    BrowserRouter,
    Link,
    NavLink,
    Navigate,
    Route,
    Routes,
    Outlet,
    useNavigate,
    useLocation,
    useSearchParams
} = router;
