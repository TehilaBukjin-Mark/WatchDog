import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let ChangePasswordModal;

const render = (props = {}) =>
    renderToStaticMarkup(
        React.createElement(ChangePasswordModal, {
            isOpen: true,
            onClose: () => {},
            onSubmit: () => {},
            error: '',
            loading: false,
            currentPassword: '',
            onCurrentPasswordChange: () => {},
            newPassword: '',
            onNewPasswordChange: () => {},
            confirmPassword: '',
            onConfirmPasswordChange: () => {},
            ...props,
        })
    );

describe('ChangePasswordModal', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom',
        });
        const { default: i18n } = await server.ssrLoadModule("/src/i18n/index.js");
        await i18n.changeLanguage("en");
        ChangePasswordModal = (
            await server.ssrLoadModule(
                '/src/components/profile/ChangePasswordModal.jsx'
            )
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    it('renders nothing while closed', () => {
        assert.equal(render({ isOpen: false }), '');
    });

    it('hides all three passwords by default and lets each be shown', () => {
        const html = render();

        assert.equal((html.match(/type="password"/g) || []).length, 3);
        assert.equal((html.match(/aria-label="Show /g) || []).length, 3);
    });

    it('shows errors and disables the form while saving', () => {
        assert.match(render({ error: 'Wrong password' }), /Wrong password/);

        const html = render({ loading: true });
        assert.match(html, /Updating\.\.\./);
        assert.equal((html.match(/<input[^>]*disabled/g) || []).length, 3);
    });
});
