import { fileURLToPath } from 'node:url';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { createServer } from 'vite';
import en from '../../src/i18n/locales/en.json' with { type: 'json' };
import he from '../../src/i18n/locales/he.json' with { type: 'json' };
import { localizeMessage } from '../../src/i18n/messages.js';

function flattenKeys(obj, parent = '') {
    return Object.entries(obj).flatMap(([key, value]) =>
        value && typeof value === 'object'
            ? flattenKeys(value, parent + key + '.')
            : [parent + key]
    ).sort();
}

describe('Remaining screen translation resources', () => {
    it('has matching English and Hebrew keys in the new sections', () => {
        for (const section of [
            'auth', 'profile', 'products', 'productStatus', 'productSort',
            'documentTypes', 'warrantyUnits', 'warrantyModes', 'notifications',
            'feedback', 'messages', 'subscriptionActions', 'legacy', 'timeline',
            'dashboard', 'subscriptions', 'avatar'
        ]) {
            assert.ok(en[section] && he[section]);
            assert.deepEqual(flattenKeys(en[section]), flattenKeys(he[section]), section);
        }
    });

    it('translates known dynamic messages without altering user-provided values', () => {
        const translate = (key, options) => {
            const [section, name] = key.split('.');
            return (he[section]?.[name] ?? options.defaultValue)
                .replace(/{{(\w+)}}/g, (_, token) => options[token] ?? '');
        };
        const message = 'File "חשבונית.pdf" exceeds the 5MB limit';
        assert.equal(localizeMessage(message, translate),
            'הקובץ "חשבונית.pdf" חורג מהמגבלה של 5MB');
        assert.equal(localizeMessage('Your MacBook Pro warranty expires on 2027-01-02.', translate),
            'האחריות שלך עבור MacBook Pro מסתיימת בתאריך 2027-01-02.');
        assert.equal(localizeMessage('Unknown server response 42', translate),
            'Unknown server response 42');
        assert.match(localizeMessage('No file selected • File "a.pdf" is empty (0 bytes)', translate),
            /לא נבחר קובץ • הקובץ "a\.pdf" ריק/);
    });
});

describe('Remaining screens render in Hebrew and English', () => {
    let server, i18n, AuthContext, MemoryRouter;
    let AuthLayout, LoginPage, RegisterPage, ForgotPasswordPage, ResetPasswordPage;
    let ProductsHero, ProductCard, ProductFilters, ProductFormModal, ProductDetailDrawer;
    let ProfilePage, ChangePasswordModal, NotificationsPage, ErrorComponent, DogLoading, AvatarPickerModal;

    const product = {
        _id: 'product-test',
        name: 'MacBook Pro',
        storeName: 'KSP',
        purchaseDate: '2026-01-01',
        warrantyEndDate: '2027-01-01',
        daysUntilExpiration: 5,
        isWarrantyExpired: false,
        documentsCount: 1,
        documents: [{
            _id: 'doc-test',
            type: 'Receipt',
            fileName: 'invoice.pdf',
            mimeType: 'application/pdf',
            uploadedAt: '2026-01-01'
        }]
    };
    const user = { name: 'Test User', email: 'test@example.com', emailNotificationsEnabled: true };
    const noop = () => {};
    const render = (Component, props = {}, route = '/') =>
        renderToStaticMarkup(React.createElement(
            MemoryRouter, { initialEntries: [route] },
            React.createElement(AuthContext.Provider, {
                value: { user, isAuthenticated: true, refreshUser: noop, login: noop, register: noop }
            }, React.createElement(Component, props))
        ));

    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            resolve: { alias: [{ find: /^react-router-dom$/, replacement: fileURLToPath(new URL('../localization-router.jsx', import.meta.url)) }] },
            appType: 'custom'
        });
        ({ MemoryRouter } = await server.ssrLoadModule('/tests/localization-router.jsx'));
        const load = async (file) => (await server.ssrLoadModule('/src/' + file)).default;
        ({ default: i18n } = await server.ssrLoadModule('/src/i18n/index.js'));
        ({ AuthContext } = await server.ssrLoadModule('/src/context/AuthContext.jsx'));
        AuthLayout = await load('components/auth/AuthLayout.jsx');
        LoginPage = await load('pages/auth/LoginPage.jsx');
        RegisterPage = await load('pages/auth/RegisterPage.jsx');
        ForgotPasswordPage = await load('pages/auth/ForgotPasswordPage.jsx');
        ResetPasswordPage = await load('pages/auth/ResetPasswordPage.jsx');
        ProductsHero = await load('components/products/ProductsHero.jsx');
        ProductCard = await load('components/products/ProductCard.jsx');
        ProductFilters = await load('components/products/ProductFilters.jsx');
        ProductFormModal = await load('components/products/ProductFormModal.jsx');
        ProductDetailDrawer = await load('components/products/ProductDetailDrawer.jsx');
        ProfilePage = await load('pages/profile/ProfilePage.jsx');
        AvatarPickerModal = await load('components/profile/AvatarPickerModal.jsx');
        ChangePasswordModal = await load('components/profile/ChangePasswordModal.jsx');
        NotificationsPage = await load('pages/NotificationsPage.jsx');
        ErrorComponent = await load('components/common/Error.jsx');
        DogLoading = await load('components/common/DogLoading.jsx');
    });

    after(async () => {
        await i18n?.changeLanguage('en');
        await server?.close();
    });

    it('localizes authentication headings, fields and recovery screens', async () => {
        await i18n.changeLanguage('he');
        assert.match(render(AuthLayout, { mode: 'login' }), /ברוכים השבים/);
        assert.match(render(LoginPage), /שכחת סיסמה/);
        assert.match(render(RegisterPage), /אימות סיסמה/);
        assert.match(render(ForgotPasswordPage), /שליחת קישור לאיפוס/);
        assert.match(render(ResetPasswordPage, {}, '/reset-password?token=example'), /אימות סיסמה חדשה/);
        await i18n.changeLanguage('en');
        assert.match(render(LoginPage), /Forgot password\?/);
    });

    it('localizes product list, form and document drawer without changing API values', async () => {
        await i18n.changeLanguage('he');
        assert.match(render(ProductsHero, { summary: { total: 2, expiringSoon: 1 } }), /מוצרים ואחריות/);
        const card = render(ProductCard, { product });
        assert.match(card, /קבלות ופרטים/);
        assert.match(card, /MacBook Pro/);
        const filters = render(ProductFilters, {
            search: '', status: 'ALL', sortBy: 'warrantyEndDate', sortOrder: 'asc'
        });
        assert.match(filters, /חיפוש מוצרים/);
        assert.match(filters, /סיום קרוב/);
        assert.match(filters, /role="combobox"[^>]*aria-label="מיון מוצרים"/);
        assert.match(filters, /<span>סיום קרוב<\/span>/);
        const form = render(ProductFormModal, { isOpen: true, onClose: noop, onSubmit: noop });
        assert.match(form, /הוספת מוצר ואחריות/);
        assert.match(form, /value="months"/);
        assert.match(form, /value="duration"/);
        const drawer = render(ProductDetailDrawer, { product });
        assert.match(drawer, /מסמכים וקבלות/);
        assert.match(drawer, /invoice\.pdf/);
        await i18n.changeLanguage('en');
        assert.match(render(ProductCard, { product }), /Receipts &amp; details/);
    });

    it('localizes profile, password dialog and notifications chrome', async () => {
        await i18n.changeLanguage('he');
        assert.match(render(ProfilePage), /פרטי חשבון/);
        assert.match(render(ProfilePage), /החלפת אווטאר/);
        const picker = render(AvatarPickerModal, { onClose: noop });
        assert.match(picker, /בחירת כלב WatchDog/);
        assert.match(picker, /הכלב הכחול/);
        assert.match(picker, /שמירת אווטאר/);
        assert.match(render(ProfilePage), /test@example\.com/);
        const password = render(ChangePasswordModal, {
            isOpen: true, currentPassword: '', newPassword: '', confirmPassword: ''
        });
        assert.match(password, /שינוי סיסמה/);
        assert.match(password, /סיסמה נוכחית/);
        assert.match(render(NotificationsPage), /התראות/);
        assert.match(render(DogLoading, { message: 'Sniffing out your subscriptions...' }), /מחפשים את המנויים שלך/);
        assert.match(render(ErrorComponent, { message: 'Password is required.' }), /יש להזין סיסמה/);
        await i18n.changeLanguage('en');
        assert.match(render(ProfilePage), /Account details/);
        assert.match(render(AvatarPickerModal, { onClose: noop }), /Choose your WatchDog/);
    });
});

describe('API error fallback localization', () => {
    const translate = (locale) => (key, options = {}) =>
        locale.messages[key.replace(/^messages\./, '')]
        ?? options.defaultValue;

    const cases = [
        'Unable to connect to the server. Please try again.',
        'Request timed out. Please try again.',
        'Your session has expired. Please log in again.',
        'Please log in again to continue.',
        'Something went wrong on the server. Please try again.',
        'Please check your input and try again.',
        'The provided credentials are incorrect.',
        'This link is invalid or has expired.',
        'This email address is already registered.',
        'The requested resource was not found.',
        'You do not have permission to perform this action.',
        'The resource has changed. Please refresh and try again.',
        'This action is not allowed in the current state.',
        'Only the subscription owner can perform this action.',
        'You are not an eligible participant in this subscription.',
        'You cannot invite yourself.',
        'This participant is already in the subscription.',
        'The owner cannot leave their own subscription.',
        'Warranty information is required.',
        'Unsupported or invalid file type.',
        'The file exceeds the allowed size limit.',
        'The maximum number of documents has been exceeded.',
        'Authentication failed.',
        'The requested action could not be completed.',
        'Something went wrong. Please try again.'
    ];

    for (const message of cases) {
        it(`localizes: ${message}`, () => {
            assert.equal(
                localizeMessage(message, translate(en)),
                message
            );

            const hebrew = localizeMessage(message, translate(he));

            assert.notEqual(hebrew, message);
            assert.match(hebrew, /[\u0590-\u05FF]/u);
        });
    }
});
