import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let SubscriptionFormModal;
let i18n;

const render = (props = {}) =>
    renderToStaticMarkup(
        React.createElement(SubscriptionFormModal, {
            isOpen: true,
            onClose: () => {},
            onSubmit: () => {},
            ...props
        })
    );

describe('SubscriptionFormModal', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom'
        });
        ({ default: i18n } = await server.ssrLoadModule("/src/i18n/index.js"));
        await i18n.changeLanguage("en");
        SubscriptionFormModal = (
            await server.ssrLoadModule(
                '/src/components/subscriptions/SubscriptionFormModal.jsx'
            )
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    it('renders nothing while closed', () => {
        assert.equal(render({ isOpen: false }), '');
    });

    it('labels every field and keeps the dialog and submit names', () => {
        const html = render();

        assert.match(html, /role="dialog"[^>]*aria-label="Add New Subscription"/);
        assert.match(html, /aria-label="Create Subscription"/);
        assert.match(html, /<select[^>]*id="sub-currency"[^>]*aria-label="Currency"/);

        for (const id of [
            'sub-name',
            'sub-category',
            'sub-price',
            'sub-frequency',
            'sub-billing-date',
            'sub-participants'
        ]) {
            assert.ok(html.includes(`for="${id}"`), `${id} has a label`);
            assert.ok(html.includes(` id="${id}"`), `${id} is rendered`);
        }
    });

    it('offers three choices with "No offer" selected and no offer details', () => {
        const html = render();
        const radios = html.match(/<input[^>]*name="sub-offer-type"[^>]*>/g);

        assert.equal(radios.length, 3);
        assert.match(radios[0], /checked=""/);
        assert.match(radios[0], /value="none"/);
        assert.doesNotMatch(html, /sub-offer-start/);
        assert.doesNotMatch(html, /sub-installments/);
    });

    it('uses the edit wording and hides invitations in edit mode', () => {
        const html = render({ subscriptionToEdit: { name: 'Spotify' } });

        assert.match(html, /aria-label="Edit Subscription — Spotify"/);
        assert.match(html, /<h2[^>]*>Edit <strong>subscription<\/strong><\/h2>/);
        assert.match(html, /aria-label="Save Changes"/);
        assert.doesNotMatch(html, /sub-participants/);
    });

    it('ignores an icon that is not a Brandfetch brand', () => {
        const html = render({ subscriptionToEdit: { name: 'Netflix', icon: 'netflix' } });

        assert.doesNotMatch(html, /Remove logo/);
    });

    it('shows API errors as an alert and locks the form while saving', () => {
        const html = render({ apiError: 'Could not save.', isSubmitting: true });

        assert.match(html, /role="alert"><p>Could not save\.<\/p>/);
        assert.match(html, /Saving\.\.\./);
        assert.match(html, /<input[^>]*id="sub-name"[^>]*disabled=""/);
    });

    it('renders the redesigned form in Hebrew and preserves API values', async () => {
        await i18n.changeLanguage('he');
        try {
            const html = render();
            assert.match(html, /aria-label="הוספת מנוי חדש"/);
            assert.match(html, /הוספת <strong>מנוי<\/strong>/);
            assert.match(html, /שם השירות/);
            assert.match(html, /יצירת מנוי/);
            assert.match(html, /aria-label="מטבע"/);
            assert.match(html, /aria-label="סגירה"/);
            assert.match(html, /value="none"/);
            assert.match(html, /value="monthly"/);
            assert.match(html, /value="ILS"/);
            const { default: BrandAutocomplete } = await server.ssrLoadModule(
                '/src/components/subscriptions/BrandAutocomplete.jsx'
            );
            const branded = renderToStaticMarkup(React.createElement(BrandAutocomplete, {
                id: 'sub-name',
                label: 'שם השירות',
                value: 'Netflix',
                icon: 'brandfetch:netflix.com',
                category: 'Streaming',
                onChange: () => {},
                onSelect: () => {},
                onRemoveLogo: () => {}
            }));
            assert.match(branded, /aria-label="הסרת לוגו"/);
            assert.match(branded, /value="Netflix"/);
        } finally {
            await i18n.changeLanguage('en');
        }
    });
});
