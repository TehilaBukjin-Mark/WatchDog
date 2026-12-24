import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let i18n;
let Toast;

const render = (props) => renderToStaticMarkup(React.createElement(Toast, props));

describe('Toast', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom'
        });
        i18n = (await server.ssrLoadModule('/src/i18n/index.js')).default;
        await i18n.changeLanguage('en');
        Toast = (await server.ssrLoadModule('/src/components/common/Toast.jsx')).default;
    });

    after(async () => {
        await server?.close();
    });

    it('renders nothing without a message', () => {
        assert.equal(render({ message: '' }), '');
    });

    it('announces the message only, with the dog as decoration', () => {
        const html = render({ message: 'Document deleted', onClose: () => {} });
        assert.match(html, /class="toast toast--success" role="status"/);
        assert.match(html, /class="dog-face dog-face--success" aria-hidden="true"/);
        assert.match(html, /Document deleted/);
        assert.match(html, /aria-label="Dismiss message"/);
    });

    it('uses a different icon for errors', () => {
        const icon = (html) => html.match(/dog-face-status">(.*?)<\/svg>/s)[1];
        assert.match(render({ message: 'x', type: 'error' }), /toast--error/);
        assert.notEqual(
            icon(render({ message: 'x', type: 'error' })),
            icon(render({ message: 'x' }))
        );
    });
    it('localizes the message and dismiss control in Hebrew', async () => {
        try {
            await i18n.changeLanguage('he');
            const html = render({ message: 'Document deleted', onClose: () => {} });
            assert.match(html, /המסמך נמחק/);
            assert.match(html, /dog-face--success/);
            assert.ok(html.includes(i18n.t('feedback.dismiss')));
        } finally {
            await i18n.changeLanguage('en');
        }
    });

});
