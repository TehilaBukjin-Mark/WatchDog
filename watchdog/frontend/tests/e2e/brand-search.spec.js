import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'WatchDogTest!2026';
const netflix = { name: 'Netflix', domain: 'netflix.com' };
const spotify = { name: 'Spotify', domain: 'spotify.com' };
const manyBrands = Array.from({ length: 10 }, (_, index) => ({
    name: `Brand ${index + 1}`,
    domain: `brand${index + 1}.com`
}));
const logoSvg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="red"/></svg>';

let searches;

// Brandfetch is always faked: no real requests, no quota use.
async function mockBrandfetch(page, { search = () => [], logo = true } = {}) {
    searches = [];

    await page.route('https://api.brandfetch.io/**', async route => {
        const url = new URL(route.request().url());
        const query = decodeURIComponent(url.pathname.split('/').pop());
        searches.push(query);

        const result = await search(query);

        if (result === 'offline') {
            await route.abort('failed');
        } else if (typeof result === 'number') {
            await route.fulfill({ status: result, body: '{}' });
        } else {
            // The page may already have cancelled a request it no longer needs.
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify(result)
            }).catch(() => {});
        }
    });

    await page.route('https://cdn.brandfetch.io/**', route =>
        logo
            ? route.fulfill({ status: 200, contentType: 'image/svg+xml', body: logoSvg })
            : route.fulfill({ status: 404 })
    );
}

async function openAdd(page) {
    await page.goto('/subscriptions?add=1');

    const dialog = page.getByRole('dialog', { name: 'Add New Subscription' });
    await expect(dialog).toBeVisible();

    return dialog;
}

const nameField = dialog => dialog.locator('#sub-name');
const brandList = dialog => dialog.getByRole('listbox', { name: 'Brands' });
const options = dialog => brandList(dialog).getByRole('option');
const removeLogo = dialog => dialog.getByRole('button', { name: 'Remove logo' });
const serviceIcon = page => page.locator('.dashboard-service-icon');

async function type(dialog, text) {
    await nameField(dialog).pressSequentially(text, { delay: 30 });
}

async function create(page, dialog) {
    await dialog.locator('#sub-price').fill('12');
    await dialog.getByRole('button', { name: 'Create Subscription', exact: true }).click();
    await expect(dialog).toBeHidden();
}

async function openEdit(page) {
    await page.locator('.dashboard-table tbody tr td').last()
        .locator('button, summary').first().click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: /^Edit Subscription/ });
    await expect(dialog).toBeVisible();

    return dialog;
}

async function save(dialog) {
    await dialog.getByRole('button', { name: 'Save Changes' }).click();
    await expect(dialog).toBeHidden();
}

test.beforeEach(async ({ page }) => {
    await page.goto('/register');
    await page.locator('#register-name').fill('QA Owner');
    await page.locator('#register-email').fill(`qa-${randomUUID()}@example.com`);
    await page.locator('#register-password').fill(password);
    await page.locator('#register-confirm-password').fill(password);
    await page.getByRole('button', { name: 'Register', exact: true }).click();
    await expect(page).toHaveURL(/\/subscriptions/);
});

test.describe('Brand search', () => {
    test('Typing sends one search, and one letter sends none', async ({ page }) => {
        await mockBrandfetch(page, { search: () => [netflix] });
        const dialog = await openAdd(page);

        await type(dialog, 'n');
        await page.waitForTimeout(600);
        expect(searches).toEqual([]);

        await type(dialog, 'etflix');
        await expect(options(dialog)).toHaveCount(1);
        expect(searches).toEqual(['netflix']);
    });

    test('A slow old answer does not replace the newer one', async ({ page }) => {
        let releaseOld;
        const oldAnswer = new Promise(resolve => { releaseOld = resolve; });

        await mockBrandfetch(page, {
            search: async query => {
                if (query === 'net') {
                    await oldAnswer;
                    return [{ name: 'Old Result', domain: 'old.com' }];
                }

                return [netflix];
            }
        });

        const dialog = await openAdd(page);
        await type(dialog, 'net');
        await expect.poll(() => searches).toEqual(['net']);

        await type(dialog, 'flix');
        await expect(options(dialog)).toContainText(['Netflix']);

        releaseOld();
        await page.waitForTimeout(300);
        await expect(options(dialog)).toHaveCount(1);
        await expect(options(dialog)).toContainText(['Netflix']);
    });

    for (const [label, answer] of [['rate limit', 429], ['network failure', 'offline']]) {
        test(`A ${label} does not prevent creating a subscription`, async ({ page }) => {
            await mockBrandfetch(page, { search: () => answer });
            const dialog = await openAdd(page);

            await type(dialog, 'My Gym');
            await expect(dialog.getByText(/Brand search is unavailable/)).toBeVisible();

            await create(page, dialog);
            await expect(page.getByText('My Gym', { exact: true })).toBeVisible();
            await expect(serviceIcon(page).locator('svg')).toBeVisible();
        });
    }

    test('A Hebrew name without a match is saved as a custom name', async ({ page }) => {
        await mockBrandfetch(page);
        const dialog = await openAdd(page);

        await type(dialog, 'חדר כושר');
        await expect(dialog.getByText('No matching brands found.')).toBeVisible();
        await dialog.getByRole('button', { name: /as a custom name$/ }).click();
        await expect(brandList(dialog)).toHaveCount(0);

        await create(page, dialog);
        await expect(page.getByText('חדר כושר', { exact: true })).toBeVisible();
        expect(searches).toEqual(['חדר כושר']);
    });

    test('A logo that fails to load falls back to the category icon', async ({ page }) => {
        await mockBrandfetch(page, { search: () => [netflix], logo: false });
        const dialog = await openAdd(page);

        await type(dialog, 'netf');
        await options(dialog).click();
        await create(page, dialog);

        await expect(serviceIcon(page).locator('svg')).toBeVisible();
        await expect(serviceIcon(page).locator('img')).toHaveCount(0);
    });
});

test.describe('Brand search - keyboard', () => {
    test.beforeEach(async ({ page }) => {
        await mockBrandfetch(page, { search: () => manyBrands });
    });

    test('Arrows keep the marked brand in view, and Enter selects it', async ({ page }) => {
        const dialog = await openAdd(page);
        await type(dialog, 'brand');
        await expect(options(dialog)).toHaveCount(10);

        for (let step = 0; step < 9; step++) {
            await page.keyboard.press('ArrowDown');
        }

        const marked = brandList(dialog).getByRole('option', { selected: true });
        await expect(marked).toContainText('Brand 9');

        const visible = await marked.evaluate(element => {
            const item = element.getBoundingClientRect();
            const list = element
                .closest('.brand-autocomplete-dropdown')
                .getBoundingClientRect();
            return item.top >= list.top && item.bottom <= list.bottom;
        });
        expect(visible).toBe(true);

        await page.keyboard.press('Enter');
        await expect(nameField(dialog)).toHaveValue('Brand 9');
        await expect(dialog).toBeVisible();
    });

    test('Tab moves straight to the next field', async ({ page }) => {
        const dialog = await openAdd(page);
        await type(dialog, 'brand');
        await expect(options(dialog)).toHaveCount(10);

        await page.keyboard.press('Tab');
        await expect(dialog.locator('#sub-category')).toBeFocused();
        await expect(brandList(dialog)).toHaveCount(0);
    });

    test('Escape closes only the list, and a click opens it again', async ({ page }) => {
        const dialog = await openAdd(page);
        await type(dialog, 'brand');
        await expect(options(dialog)).toHaveCount(10);

        await page.keyboard.press('Escape');
        await expect(brandList(dialog)).toHaveCount(0);
        await expect(dialog).toBeVisible();

        await nameField(dialog).click();
        await expect(options(dialog)).toHaveCount(10);
    });
});

test.describe('Brand logo', () => {
    test.beforeEach(async ({ page }) => {
        await mockBrandfetch(page, {
            search: query => (query.toLowerCase().startsWith('spot') ? [spotify] : [netflix])
        });
    });

    test('Editing the name keeps the logo, a different name drops it', async ({ page }) => {
        const dialog = await openAdd(page);
        await type(dialog, 'netf');
        await options(dialog).click();
        await expect(removeLogo(dialog)).toBeVisible();

        await nameField(dialog).press('End');
        await type(dialog, ' Family');
        await expect(removeLogo(dialog)).toBeVisible();
        await create(page, dialog);

        await page.reload();
        await expect(page.getByText('Netflix Family', { exact: true })).toBeVisible();
        await expect(serviceIcon(page).locator('img[src*="netflix.com"]')).toBeVisible();

        const edit = await openEdit(page);
        await nameField(edit).fill('My Gym');
        await expect(removeLogo(edit)).toHaveCount(0);
    });

    test('A saved logo can be kept, replaced and removed', async ({ page }) => {
        const dialog = await openAdd(page);
        await type(dialog, 'netf');
        await options(dialog).click();
        await create(page, dialog);

        const logo = domain => serviceIcon(page).locator(`img[src*="${domain}"]`);

        let edit = await openEdit(page);
        await edit.locator('#sub-price').fill('20');
        await save(edit);
        await expect(logo('netflix.com')).toBeVisible();

        edit = await openEdit(page);
        await nameField(edit).fill('');
        await type(edit, 'spot');
        await options(edit).click();
        await save(edit);
        await expect(logo('spotify.com')).toBeVisible();

        edit = await openEdit(page);
        await removeLogo(edit).click();
        await save(edit);

        await page.reload();
        await expect(serviceIcon(page).locator('svg')).toBeVisible();
        await expect(serviceIcon(page).locator('img')).toHaveCount(0);
    });

    test('The list fits a phone screen', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        const dialog = await openAdd(page);
        await type(dialog, 'netf');
        await expect(options(dialog)).toHaveCount(1);

        const list = await dialog.locator('.brand-autocomplete-dropdown').boundingBox();
        const frame = await dialog.boundingBox();
        expect(list.x).toBeGreaterThanOrEqual(frame.x);
        expect(list.x + list.width).toBeLessThanOrEqual(frame.x + frame.width);

        const overflow = await dialog.evaluate(
            element => element.scrollWidth - element.clientWidth
        );
        expect(overflow).toBeLessThanOrEqual(1);
    });
});
