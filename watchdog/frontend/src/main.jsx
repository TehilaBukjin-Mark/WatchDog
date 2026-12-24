import './styles/notifications.css';
import React from 'react';
import { GoogleOAuthProvider } from '@react-oauth/google';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import './styles/theme.css';
import './styles/common.css';
import './styles/auth.css';
import './styles/subscriptions.css';
import './styles/products.css';
import './styles/ui.css';

const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();

function GoogleAuthProvider({ children }) {
    if (!googleClientId || import.meta.env.VITE_USE_MOCK_API === 'true') {
        return children;
    }

    return (
        <GoogleOAuthProvider clientId={googleClientId} locale="en">
            {children}
        </GoogleOAuthProvider>
    );
}

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        <GoogleAuthProvider>
            <BrowserRouter>
                <AuthProvider>
                    <App />
                </AuthProvider>
            </BrowserRouter>
        </GoogleAuthProvider>
    </React.StrictMode>
);