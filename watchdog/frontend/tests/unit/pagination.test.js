import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import React from 'react';
import usePagination from '../../src/hooks/usePagination.js';

const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');

globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const { createRoot } = await import('react-dom/client');
const act = React.act ?? (await import('react-dom/test-utils')).act;

after(() => dom.window.close());

const makeItems = count =>
    Array.from({ length: count }, (_, index) => index + 1);

function setup(t) {
    const container = document.createElement('div');
    document.body.appendChild(container);

    const root = createRoot(container);
    let result;

    function Probe({ items, resetKey, highlightedIndex, pageSize }) {
        result = usePagination(items, resetKey, highlightedIndex, pageSize);
        return null;
    }

    t.after(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    return {
        get result() {
            return result;
        },

        async render(items, resetKey = '', highlightedIndex = -1, pageSize) {
            await act(async () => {
                root.render(React.createElement(Probe, {
                    items,
                    resetKey,
                    highlightedIndex,
                    pageSize
                }));
            });
        },

        async goToPage(page) {
            await act(async () => result.goToPage(page));
        }
    };
}

test('handles an empty list', async t => {
    const hook = setup(t);
    await hook.render([]);

    assert.equal(hook.result.totalPages, 0);
    assert.deepEqual(hook.result.paginatedItems, []);
});

test('ten items fit on one page', async t => {
    const hook = setup(t);
    await hook.render(makeItems(10));

    assert.equal(hook.result.totalPages, 1);
    assert.equal(hook.result.paginatedItems.length, 10);
});

test('eleven items create a second page', async t => {
    const hook = setup(t);
    await hook.render(makeItems(11));
    await hook.goToPage(2);

    assert.equal(hook.result.totalPages, 2);
    assert.deepEqual(hook.result.paginatedItems, [11]);
});

test('twenty-five items are divided into three pages', async t => {
    const hook = setup(t);
    await hook.render(makeItems(25));
    await hook.goToPage(3);

    assert.equal(hook.result.totalPages, 3);
    assert.deepEqual(hook.result.paginatedItems, [21, 22, 23, 24, 25]);
});

test('rejects invalid page numbers', async t => {
    const hook = setup(t);
    await hook.render(makeItems(25));

    await hook.goToPage(0);
    await hook.goToPage(4);
    await hook.goToPage(1.5);

    assert.equal(hook.result.currentPage, 1);
});

test('resets pagination when filters change', async t => {
    const hook = setup(t);
    const items = makeItems(25);

    await hook.render(items, 'all');
    await hook.goToPage(3);
    await hook.render(items, 'filtered');

    assert.equal(hook.result.currentPage, 1);
});

test('preserves the current page after data refresh', async t => {
    const hook = setup(t);

    await hook.render(makeItems(25));
    await hook.goToPage(2);
    await hook.render(makeItems(30));

    assert.equal(hook.result.currentPage, 2);
});

test('moves to a valid page after deletion', async t => {
    const hook = setup(t);

    await hook.render(makeItems(21));
    await hook.goToPage(3);
    await hook.render(makeItems(20));

    assert.equal(hook.result.currentPage, 2);
    assert.equal(hook.result.totalPages, 2);
});

test('navigates to the highlighted notification item', async t => {
    const hook = setup(t);
    const items = makeItems(25);

    await hook.render(items, '', 22);

    assert.equal(hook.result.currentPage, 3);
    assert.ok(hook.result.paginatedItems.includes(23));

    await hook.render(items);

    assert.equal(hook.result.currentPage, 3);
});


test('supports nine items per page', async t => {
    const hook = setup(t);
    await hook.render(makeItems(19), '', -1, 9);

    assert.equal(hook.result.pageSize, 9);
    assert.equal(hook.result.totalPages, 3);
    assert.equal(hook.result.paginatedItems.length, 9);

    await hook.goToPage(3);
    assert.deepEqual(hook.result.paginatedItems, [19]);
});

test('highlights the correct page with custom page size', async t => {
    const hook = setup(t);
    await hook.render(makeItems(19), '', 18, 9);

    assert.equal(hook.result.currentPage, 3);
    assert.deepEqual(hook.result.paginatedItems, [19]);
});
