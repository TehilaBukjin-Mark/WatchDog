import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let i18n;
let ProductDetailDrawer;

const product = {
    _id: 'p1',
    name: 'MacBook',
    storeName: 'iDigital',
    purchaseDate: '2025-12-28T00:00:00.000Z',
    warrantyEndDate: '2026-12-28T00:00:00.000Z',
    daysUntilExpiration: 13,
    documents: []
};

const documents = (count) =>
    Array.from({ length: count }, (_, index) => ({
        _id: `d${index}`,
        fileName: `file-${index}.pdf`,
        mimeType: 'application/pdf',
        type: 'Receipt',
        uploadedAt: '2025-12-28T00:00:00.000Z'
    }));

const render = (props = {}) =>
    renderToStaticMarkup(React.createElement(ProductDetailDrawer, { product, ...props }));

describe('ProductDetailDrawer', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom'
        });
        i18n = (await server.ssrLoadModule('/src/i18n/index.js')).default;
        await i18n.changeLanguage('en');
        ProductDetailDrawer = (
            await server.ssrLoadModule('/src/components/products/ProductDetailDrawer.jsx')
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    it('renders nothing without a product, and a placeholder while loading', () => {
        assert.equal(render({ product: null }), '');

        const html = render({ product: null, loading: true });
        assert.match(html, /aria-label="Loading product details"/);
        assert.doesNotMatch(html, /Edit details/);
    });

    it('shows the status, dates and store', () => {
        const html = render();
        assert.match(html, /is-expiringSoon/);
        assert.match(html, /Expiring soon/);
        assert.match(html, /<strong>13 days<\/strong> remaining/);
        assert.match(html, /<bdi>iDigital<\/bdi>/);
        assert.match(html, /Dec 28, 2025/);
        assert.match(html, /Warranty ends/);
    });

    it('describes an expired warranty, including one that expired today', () => {
        const html = render({
            product: { ...product, daysUntilExpiration: -75, isWarrantyExpired: true }
        });
        assert.match(html, /Expired <strong>75 days<\/strong> ago/);
        assert.match(html, /Warranty ended/);

        assert.match(
            render({ product: { ...product, daysUntilExpiration: 0 } }),
            /Expires Today/
        );
    });

    it('leaves out missing notes and store', () => {
        const html = render({ product: { ...product, storeName: '' } });
        assert.doesNotMatch(html, /Purchased at/);
        assert.doesNotMatch(html, /Notes/);
    });

    it('offers uploading only while there is room', () => {
        assert.match(render(), /0 of 5/);
        assert.match(
            render({ product: { ...product, documents: documents(2) } }),
            /Add document.*3 left, up to 5MB/
        );

        const full = render({ product: { ...product, documents: documents(5) } });
        assert.match(full, /5 of 5/);
        assert.doesNotMatch(full, /Add document/);
    });
    it('localizes the redesigned product details without translating filenames', async () => {
        try {
            await i18n.changeLanguage('he');
            const html = render({ product: { ...product, documents: documents(2) } });
            assert.match(html, /קבלות <strong>ופרטים<\/strong>/);
            assert.match(html, /מסמכים וקבלות/);
            assert.match(html, /2 מתוך 5/);
            assert.match(html, /הוספת מסמך/);
            assert.match(html, /file-0\.pdf/);
            assert.match(html, /נותרו/);
            assert.doesNotMatch(html, /עריכת פרטים/);
            assert.match(html, /שינוי השם של file-0\.pdf/);
        } finally {
            await i18n.changeLanguage('en');
        }
    });

});
