import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let ProductFormModal;

const render = (props = {}) =>
    renderToStaticMarkup(
        React.createElement(ProductFormModal, {
            isOpen: true,
            onClose: () => {},
            onSubmit: () => {},
            ...props
        })
    );

describe('ProductFormModal', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom'
        });
        const { default: i18n } = await server.ssrLoadModule("/src/i18n/index.js");
        await i18n.changeLanguage("en");
        ProductFormModal = (
            await server.ssrLoadModule(
                '/src/components/products/ProductFormModal.jsx'
            )
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    it('renders nothing while closed', () => {
        assert.equal(render({ isOpen: false }), '');
    });

    it('labels every field and defaults to a 12 month warranty', () => {
        const html = render();

        assert.match(html, /role="dialog"[^>]*aria-label="Add Product &amp; Warranty"/);
        for (const id of [
            'product-name',
            'product-purchase-date',
            'product-warranty-duration',
            'product-store',
            'product-notes'
        ]) {
            assert.ok(html.includes(`for="${id}"`), `${id} has a label`);
            assert.ok(html.includes(` id="${id}"`), `${id} is rendered`);
        }
        assert.match(html, /id="product-warranty-duration"[^>]*value="12"/);
        assert.match(html, /type="file"/);
        assert.match(html, /Up to 5 files, PDF or image/);
        assert.doesNotMatch(html, /placeholder=/);
        assert.match(html, /Warranty · until /);
    });

    it('opens an existing product on its end date, without the upload area', () => {
        const html = render({
            initialProduct: {
                name: 'Kettle',
                purchaseDate: '2026-01-02T00:00:00.000Z',
                warrantyEndDate: '2027-01-02T00:00:00.000Z'
            }
        });

        assert.match(html, /aria-label="Edit Product &amp; Warranty"/);
        assert.match(html, /<h2[^>]*>Edit <strong>product<\/strong><\/h2>/);
        assert.match(html, /id="product-warranty-end"[^>]*value="2027-01-02"/);
        assert.match(html, /Save changes/);
        assert.doesNotMatch(html, /type="file"/);
    });

    it('locks the actions while saving', () => {
        const html = render({ submitting: true });

        assert.match(html, /Saving\.\.\./);
        assert.equal(html.match(/<button[^>]*disabled=""/g).length, 3);
    });
});
