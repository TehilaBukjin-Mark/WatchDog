import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';

let server;
let ProductCard;
let ProductCardView;
let ProductFiltersView;
let ProductThumbnail;
let ProductFilters;
let Button;
let IconButton;

const makeProduct = (overrides = {}) => ({
    _id: 'product-1',
    name: 'Television',
    storeName: 'KSP',
    daysUntilExpiration: 200,
    isWarrantyExpired: false,
    warrantyEndDate: '2027-01-01',
    documentsCount: 2,
    ...overrides,
});

const render = (product, props = {}) =>
    renderToStaticMarkup(
        React.createElement(ProductCard, {
            product,
            onOpen: () => {},
            onDelete: () => {},
            ...props,
        })
    );

const getText = (html) =>
    html.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const getButtons = (html) => html.match(/<button\b[\s\S]*?<\/button>/g) || [];

// The pure ProductCardView exposes the same event handlers without hooks.
const findButtonElements = (node) => {
    if (Array.isArray(node)) return node.flatMap(findButtonElements);
    if (!React.isValidElement(node)) return [];
    if (node.type === Button || node.type === IconButton || node.type === 'button') return [node];
    return findButtonElements(node.props.children);
};

describe('ProductCard', () => {
    before(async () => {
        server = await createServer({
            server: { middlewareMode: true, hmr: false },
            appType: 'custom',
        });

        const { default: i18n } = await server.ssrLoadModule("/src/i18n/index.js");
        await i18n.changeLanguage("en");
        ({ default: ProductCard, ProductCardView } = await server.ssrLoadModule('/src/components/products/ProductCard.jsx'));

        ProductThumbnail = (
            await server.ssrLoadModule('/src/components/products/ProductThumbnail.jsx')
        ).default;

        ({ default: ProductFilters, ProductFiltersView } = await server.ssrLoadModule('/src/components/products/ProductFilters.jsx'));

        Button = (
            await server.ssrLoadModule('/src/components/common/Button.jsx')
        ).default;

        IconButton = (
            await server.ssrLoadModule('/src/components/common/IconButton.jsx')
        ).default;
    });

    after(async () => {
        await server?.close();
    });

    for (const days of [200, 5, -5]) {
        it(`shows details, edit and delete buttons (${days} days)`, () => {
            const buttons = getButtons(
                render(makeProduct({ daysUntilExpiration: days }))
            );

            assert.deepEqual(buttons.map(getText), [
                'Receipts & details 2',
                '',
                '',
            ]);
            const edit = buttons.find(b => b.includes('aria-label="Edit Television"'));
            const remove = buttons.find(b => b.includes('aria-label="Delete Television"'));
            assert.ok(edit);
            assert.ok(remove);
            assert.match(edit, /<svg/);
            assert.match(remove, /<svg/);
        });
    }

    it('shows the first letter of the name when there is no image', () => {
        const tile = (name) =>
            renderToStaticMarkup(
                React.createElement(ProductThumbnail, { product: makeProduct({ name }) })
            ).match(
                /wd-thumbnail-placeholder"[^>]*>([^<]*)</
            )[1];

        assert.equal(tile('television'), 'T');
        assert.equal(tile(' מכונת קפה DeLonghi'), 'מ');
    });

    it('calls the matching handler from each button', () => {
        const product = makeProduct();
        const calls = [];

        const buttons = findButtonElements(
            ProductCardView({
                product,
                onOpen: (id) => calls.push(['open', id]),
                onEdit: (item) => calls.push(['edit', item]),
                onDelete: (item) => calls.push(['delete', item]),
            })
        );

        assert.equal(buttons.length, 3);
        const details = buttons.find(b => b.props['aria-label']?.startsWith('Receipts & details for '));
        const edit = buttons.find(b => b.type === IconButton && b.props.label === 'Edit Television');
        const remove = buttons.find(b => b.type === IconButton && b.props.label === 'Delete Television');

        assert.ok(details);
        assert.ok(edit);
        assert.ok(remove);

        details.props.onClick();
        edit.props.onClick();
        remove.props.onClick();

        assert.deepEqual(calls, [
            ['open', 'product-1'],
            ['edit', product],
            ['delete', product],
        ]);
    });

    it('disables all three buttons while a mutation is running', () => {
        const buttons = getButtons(render(makeProduct(), { disabled: true }));

        assert.equal(buttons.length, 3);
        assert.ok(buttons.every((button) => button.includes('disabled=""')));
    });

    it('hides the count when there are no documents', () => {
        const [details] = getButtons(
            render(makeProduct({ documentsCount: undefined }))
        );

        assert.equal(getText(details), 'Receipts & details');
    });

    it('shows a status chip only on expiring-soon and expired cards', () => {
        const chip = (days) =>
            render(makeProduct({ daysUntilExpiration: days })).match(
                /wd-product-chip">([^<]*)</
            )?.[1];

        assert.equal(chip(200), undefined);
        assert.equal(chip(5), 'Expiring soon');
        assert.equal(chip(-5), 'Expired');
    });

    it('writes the end date with a short month name', () => {
        assert.match(getText(render(makeProduct())), /Ends Jan 1, 2027/);
    });

    it('offers every sort field and direction in one menu', () => {
        const calls = [];
        const tree = ProductFiltersView({
            search: '',
            status: 'ALL',
            sortBy: 'warrantyEndDate',
            sortOrder: 'asc',
            onSearchChange: () => {},
            onStatusChange: () => {},
            onSortByChange: (field) => calls.push(field),
            onSortOrderChange: (direction) => calls.push(direction),
        });

        const find = (node) => {
            if (Array.isArray(node)) return node.map(find).find(Boolean);
            if (!React.isValidElement(node)) return undefined;
            return node.props.options ? node : find(node.props.children);
        };
        const select = find(tree);

        assert.equal(select.props.value, 'warrantyEndDate:asc');
        assert.deepEqual(
            select.props.options.map((option) => option.value).sort(),
            ['warrantyEndDate', 'purchaseDate', 'name']
                .flatMap((field) => [`${field}:asc`, `${field}:desc`])
                .sort()
        );

        select.props.onChange('name:desc');
        assert.deepEqual(calls, ['name', 'desc']);
    });

    it('words the day-zero and one-day cases correctly', () => {
        const text = (overrides) => getText(render(makeProduct(overrides)));

        const expiredToday = text({
            daysUntilExpiration: 0,
            isWarrantyExpired: true,
        });
        assert.match(expiredToday, /Expired Today/);
        assert.doesNotMatch(expiredToday, /0 days/);

        assert.match(text({ daysUntilExpiration: 0 }), /Expires Today/);
        assert.match(text({ daysUntilExpiration: 1 }), /1 day left/);
        assert.match(text({ daysUntilExpiration: -1 }), /1 day since it ended/);
    });
});
