import { assertResponsiveActions } from './helpers/dialog-layout.js';
import { chooseOption } from './helpers/dropdown.js';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'WatchDogTest!2026';
const apiOrigin = 'http://localhost:5002';
const browserErrors = new WeakMap();

async function selectDisplayCurrency(page, currency) {
    const selector = page.locator('.wd-currency-switcher button');

    await chooseOption(selector, currency);
    await expect(selector).toHaveAttribute('value', currency);
    await expect(selector).toBeEnabled();
}

function account(name = 'QA Owner') {
    return {
        name,
        email: `qa-${randomUUID()}@example.com`,
        password
    };
}

async function protect(page) {
    const errors = [];
    browserErrors.set(page, errors);

    page.on('pageerror', error => errors.push(error.message));

    await page.route('**/*', async route => {
        const request = route.request();

        const origin = new URL(request.url()).origin;

        if (origin === 'https://api.brandfetch.io') {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: '[]'
            });
            return;
        }

        if (origin === 'https://cdn.brandfetch.io') {
            await route.abort();
            return;
        }

        if (
            ['xhr', 'fetch'].includes(request.resourceType()) &&
            new URL(request.url()).origin !== apiOrigin
        ) {
            errors.push(`Unexpected API destination: ${request.url()}`);
            await route.abort();
            return;
        }

        await route.continue();
    });
}

function apiResponse(page, method, suffix) {
    return page.waitForResponse(response =>
        new URL(response.url()).origin === apiOrigin &&
        new URL(response.url()).pathname.endsWith(suffix) &&
        response.request().method() === method
    );
}

async function register(page, user) {
    await page.goto('/register');

    await page.locator('#register-name').fill(user.name);
    await page.locator('#register-email').fill(user.email);
    await page.locator('#register-password').fill(user.password);
    await page.locator('#register-confirm-password').fill(user.password);

    const responsePromise = apiResponse(page, 'POST', '/auth/register');

    await page.getByRole('button', { name: 'Register', exact: true }).click();

    expect((await responsePromise).ok()).toBeTruthy();

    await expect(page).toHaveURL(/\/subscriptions/);
    await expect(page.getByRole('heading', {
        name: 'All subscriptions'
    })).toBeVisible();
}

async function localDate(page, offset = 0) {
    return page.evaluate(days => {
        const date = new Date();
        date.setDate(date.getDate() + days);

        return new Date(
            date.getTime() - date.getTimezoneOffset() * 60000
        ).toISOString().slice(0, 10);
    }, offset);
}

function row(page, name) {
    return page.locator('.dashboard-table tbody tr').filter({
        has: page.getByText(name, { exact: true })
    });
}

async function openAdd(page) {
    await page.goto('/subscriptions?add=1');

    const dialog = page.getByRole('dialog', {
        name: 'Add New Subscription'
    });

    await expect(dialog).toBeVisible();
    return dialog;
}

async function fillForm(page, dialog, name, price = '12', frequency = 'weekly') {
    await dialog.locator('#sub-name').fill(name);
    await dialog.locator('#sub-price').fill(price);
    await chooseOption(dialog.locator('#sub-currency'), 'USD');
    await chooseOption(dialog.locator('#sub-frequency'), frequency);
    await dialog.locator('#sub-billing-date').fill(await localDate(page));
}

async function submitCreate(page, dialog, name) {
    await dialog.getByRole('button', {
        name: 'Create Subscription',
        exact: true
    }).click();

    await expect(dialog).toBeHidden();
    await expect(row(page, name)).toBeVisible();
}

async function createSubscription(page, name, price = '12') {
    const dialog = await openAdd(page);
    await fillForm(page, dialog, name, price);
    await submitCreate(page, dialog, name);
}

async function details(page, name) {
    await row(page, name).locator('.dashboard-service').click();

    const dialog = page.getByRole('dialog', {
        name,
        exact: true
    });

    await expect(dialog).toBeVisible();
    return dialog;
}

async function action(page, name, actionName) {
    await row(page, name)
        .locator('td').last()
        .locator('button, summary').first()
        .click();

    await page.getByRole('button', {
        name: actionName,
        exact: true
    }).click();
}

async function clickOutside(page) {
    await page.locator('.modal-overlay').last().click({
        position: { x: 2, y: 2 }
    });
}

async function invite(page, dialog, email) {
    await dialog.locator('#participant-email').fill(email);

    const responsePromise = apiResponse(page, 'POST', '/participants');

    await dialog.getByRole('button', {
        name: 'Send Invitation'
    }).click();

    return responsePromise;
}

test.describe('WatchDog UI regression', () => {

    test('Brandfetch: select and persist subscription logo', async ({ page }) => {
        await page.route('https://api.brandfetch.io/**', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'application/json',
                body: JSON.stringify([
                    { name: 'Netflix', domain: 'netflix.com' }
                ])
            });
        });

        await page.route('https://cdn.brandfetch.io/**', async route => {
            await route.fulfill({
                status: 200,
                contentType: 'image/svg+xml',
                body: '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><rect width="128" height="128" fill="red"/></svg>'
            });
        });

        const dialog = await openAdd(page);
        await fillForm(page, dialog, 'Netf');
        await dialog.locator('#sub-name').click();

        await dialog.getByRole('option', {
            name: /Netflix/i
        }).click();

        await expect(dialog.locator('#sub-name')).toHaveValue('Netflix');
        await expect(dialog.getByRole('button', { name: 'Remove logo' })).toBeVisible();

        await submitCreate(page, dialog, 'Netflix');

        const logo = row(page, 'Netflix').locator(
            'img[src*="netflix.com"]'
        );

        await expect(logo).toBeVisible();

        await page.reload();

        await expect(logo).toBeVisible();
        await expect(logo).toHaveJSProperty('complete', true);
        await expect(logo).not.toHaveJSProperty('naturalWidth', 0);
    });

    test.beforeEach(async ({ page }) => {
        await protect(page);
        await register(page, account());
    });

    test.afterEach(async ({ page }) => {
        expect(browserErrors.get(page) || []).toEqual([]);
    });

    test('Profile menu: name, outside click, Escape, navigation and logout', async ({ page }) => {
        const avatar = page.getByLabel('Account menu');
        const menu = page.locator('.dashboard-account-menu');

        await avatar.click();
        await expect(menu.getByText('QA Owner', { exact: true })).toBeVisible();

        await page.getByRole('heading', { name: 'All subscriptions' }).click();
        await expect(menu).toBeHidden();

        await avatar.click();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();

        await avatar.click();
        await menu.getByRole('link', { name: 'My profile' }).click();
        await expect(page).toHaveURL(/\/profile/);
        await expect(menu).toBeHidden();

        await avatar.click();
        await menu.getByRole('button', { name: 'Logout' }).click();
        await expect(page).toHaveURL(/\/login/);
    });

    test('Personal subscription: one price, frequency and no empty participants', async ({ page }) => {
        await selectDisplayCurrency(page, 'USD');
        await createSubscription(page, 'Personal Weekly', '5');

        let dialog = await details(page, 'Personal Weekly');

        await expect(dialog.locator('.sub-details-price')).toHaveCount(1);
        await expect(dialog.getByText('Subscription price')).toBeVisible();
        await expect(dialog.getByText('$5.00', { exact: true })).toBeVisible();
        await expect(dialog.getByText('/ week', { exact: true })).toBeVisible();
        await expect(dialog.getByText('Participants (0)')).toHaveCount(0);
        await expect(dialog.getByText('Your share')).toHaveCount(0);
        await expect(dialog.getByText('Invite participants')).toBeVisible();

        await dialog.getByRole('heading', { name: 'Personal Weekly' }).click();
        await expect(dialog).toBeVisible();

        await clickOutside(page);
        await expect(dialog).toBeHidden();

        dialog = await details(page, 'Personal Weekly');
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();

        dialog = await details(page, 'Personal Weekly');
        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(dialog).toBeHidden();

        await page.reload();
        await expect(row(page, 'Personal Weekly')).toBeVisible();
    });

    test('Edit subscription and persist changes after refresh', async ({ page }) => {
        await selectDisplayCurrency(page, 'USD');
        await createSubscription(page, 'Original Plan', '5');

        await action(page, 'Original Plan', 'Edit');

        const dialog = page.getByRole('dialog');

        await expect(dialog.locator('#sub-name')).toHaveValue('Original Plan');
        await expect(dialog.locator('#sub-price')).toHaveValue('5');

        await dialog.locator('#sub-name').fill('Updated Plan');
        await dialog.locator('#sub-price').fill('9.50');
        await chooseOption(dialog.locator('#sub-frequency'), 'monthly');

        await dialog.getByRole('button', { name: 'Save Changes' }).click();

        await expect(dialog).toBeHidden();
        await page.reload();

        await expect(row(page, 'Original Plan')).toHaveCount(0);

        const updated = await details(page, 'Updated Plan');

        await expect(updated.getByText('$9.50', { exact: true })).toBeVisible();
        await expect(updated.getByText('/ month', { exact: true })).toBeVisible();
    });

    test('Price validation: missing name, missing price, negative price and zero price', async ({ page }) => {
        await selectDisplayCurrency(page, 'USD');
        const dialog = await openAdd(page);
        const submit = dialog.getByRole('button', { name: 'Create Subscription' });

        await submit.click();
        await expect(dialog.getByText('Subscription name is required.')).toBeVisible();

        await dialog.locator('#sub-name').fill('Zero Price Plan');

        await submit.click();

        await expect(dialog.getByText(
            'Price must be non-negative with up to two decimal places.'
        )).toBeVisible();

        await dialog.locator('#sub-price').fill('-5');
        await expect(dialog.locator('#sub-price')).not.toHaveValue('-5');

        await dialog.locator('#sub-price').fill('0');
        await chooseOption(dialog.locator('#sub-currency'), 'USD');

        await submitCreate(page, dialog, 'Zero Price Plan');

        const result = await details(page, 'Zero Price Plan');

        await expect(result.getByText('$0.00', { exact: true })).toBeVisible();
    });

    test('Free trial: default date, invalid duration and summary updates', async ({ page }) => {
        const dialog = await openAdd(page);
        await fillForm(page, dialog, 'Free Trial Plan');

        await dialog.locator('input[value="freeTrial"]').check();

        await expect(dialog.locator('#sub-offer-start'))
            .toHaveValue(await localDate(page));

        const summary = dialog.getByText('Offer Summary', { exact: true });
        const days = dialog.locator('#sub-offer-days');

        await expect(summary).toHaveCount(0);

        for (const invalid of ['0', '-1', '1.5', '']) {
            await days.fill(invalid);
            await expect(summary).toHaveCount(0);
        }

        await days.fill('5');
        await expect(summary).toBeVisible();
        await expect(dialog.getByText('Offer price: $0.00')).toBeVisible();

        await days.fill('');
        await expect(summary).toHaveCount(0);

        await dialog.getByRole('button', { name: 'Create Subscription' }).click();

        await expect(dialog.getByText(
            'Offer duration in days must be at least 1.'
        )).toBeVisible();

        await days.fill('7');

        await submitCreate(page, dialog, 'Free Trial Plan');
        await page.reload();
        await expect(row(page, 'Free Trial Plan')).toContainText('Trial');
    });

    test('Introductory offer: missing price and invalid end date', async ({ page }) => {
        const dialog = await openAdd(page);

        await fillForm(page, dialog, 'Introductory Plan');

        await dialog.locator('input[value="introductoryPrice"]').check();
        await dialog.locator('input[value="endDate"]').check();

        const summary = dialog.getByText('Offer Summary', { exact: true });

        await dialog.locator('#sub-offer-end').fill(await localDate(page, 5));
        await expect(summary).toHaveCount(0);

        await dialog.locator('#sub-offer-price').fill('2.50');
        await expect(summary).toBeVisible();

        await dialog.locator('#sub-offer-end').fill(await localDate(page, -1));
        await expect(summary).toHaveCount(0);

        await dialog.getByRole('button', { name: 'Create Subscription' }).click();

        await expect(dialog.getByText(
            'Offer end date must be on or after the start date.'
        )).toBeVisible();

        await dialog.locator('#sub-offer-end').fill(await localDate(page, 7));

        await expect(summary).toBeVisible();
        await expect(dialog.getByText('Offer price: $2.50')).toBeVisible();

        await submitCreate(page, dialog, 'Introductory Plan');
    });

    test('Yearly installments: invalid amounts and frequency reset', async ({ page }) => {
        const dialog = await openAdd(page);
        await fillForm(page, dialog, 'Yearly Plan', '120', 'yearly');

        const installments = dialog.locator('#sub-installments');

        for (const value of ['0', '13', '1.5']) {
            await installments.fill(value);

            await dialog.getByRole('button', {
                name: 'Create Subscription'
            }).click();

            await expect(dialog.getByText(
                'Installments count must be a whole number between 1 and 12.'
            )).toBeVisible();
        }

        await installments.fill('12');

        await expect(dialog.getByText(
            /12 monthly installments of approximately/
        )).toBeVisible();

        await chooseOption(dialog.locator('#sub-frequency'), 'monthly');
        await expect(installments).toHaveCount(0);

        await chooseOption(dialog.locator('#sub-frequency'), 'yearly');
        await expect(installments).toHaveValue('1');

        await installments.fill('12');

        await submitCreate(page, dialog, 'Yearly Plan');
        await expect(row(page, 'Yearly Plan')).toContainText('12 installments');
    });

    test('Cancel and delete: dismiss confirmations, confirm and verify persistence', async ({ page }) => {
        await createSubscription(page, 'Cancel Test');

        await action(page, 'Cancel Test', 'Cancel subscription');

        let dialog = page.getByRole('dialog', { name: 'Cancel Subscription' });
        await assertResponsiveActions(page, dialog.locator('.form-dialog-actions'), { dialog, minButtons: 2 });

        await dialog.getByRole('button', { name: 'Keep Active' }).click();
        await expect(dialog).toBeHidden();

        await action(page, 'Cancel Test', 'Cancel subscription');

        await clickOutside(page);
        await expect(dialog).toBeHidden();

        await action(page, 'Cancel Test', 'Cancel subscription');

        await dialog.getByRole('button', { name: 'Confirm Cancellation' }).click();

        await expect(dialog).toBeHidden();
        await expect(row(page, 'Cancel Test')).toContainText('Cancelled');

        await page.reload();
        await expect(row(page, 'Cancel Test')).toContainText('Cancelled');

        await action(page, 'Cancel Test', 'Delete');

        dialog = page.getByRole('dialog', { name: 'Delete Subscription' });

        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(row(page, 'Cancel Test')).toBeVisible();

        await action(page, 'Cancel Test', 'Delete');

        await dialog.getByRole('button', { name: 'Delete', exact: true }).click();

        await expect(dialog).toBeHidden();
        await expect(row(page, 'Cancel Test')).toHaveCount(0);

        await page.reload();
        await expect(row(page, 'Cancel Test')).toHaveCount(0);
    });

    test('Slow request: prevent double submission and dismissal during saving', async ({ page }) => {
        let requests = 0;
        let release;

        const gate = new Promise(resolve => { release = resolve; });

        const pattern = `${apiOrigin}/**/subscriptions`;

        await page.route(pattern, async route => {
            if (route.request().method() === 'POST') {
                requests++;
                await gate;
            }

            await route.continue();
        });

        try {
            const dialog = await openAdd(page);
            await fillForm(page, dialog, 'Slow Request Plan');

            await dialog.getByRole('button', {
                name: 'Create Subscription'
            }).dblclick();

            await expect(dialog.getByRole('button', {
                name: 'Saving...'
            })).toBeDisabled();

            await page.keyboard.press('Escape');
            await expect(dialog).toBeVisible();

            await clickOutside(page);
            await expect(dialog).toBeVisible();

            const close = dialog.getByRole('button', {
                name: 'Close', exact: true
            });

            await expect(close).toBeDisabled();
            await close.click({ force: true });
            await expect(dialog).toBeVisible();

            release();

            await expect(dialog).toBeHidden();
            await expect(row(page, 'Slow Request Plan')).toHaveCount(1);

            expect(requests).toBe(1);
        } finally {
            release();
        }
    });

    test('Network failure: keep form data and allow successful retry', async ({ page }) => {
        const pattern = `${apiOrigin}/**/subscriptions`;

        await page.route(pattern, async route => {
            if (route.request().method() === 'POST') {
                await route.abort('failed');
            } else {
                await route.continue();
            }
        });

        const dialog = await openAdd(page);
        await fillForm(page, dialog, 'Network Recovery Plan');

        const submit = dialog.getByRole('button', {
            name: 'Create Subscription'
        });

        await submit.click();

        await expect(submit).toBeEnabled();
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('#sub-name')).toHaveValue('Network Recovery Plan');
        await expect(dialog.locator('#sub-price')).toHaveValue('12');

        await page.unroute(pattern);

        await submitCreate(page, dialog, 'Network Recovery Plan');

        await expect(row(page, 'Network Recovery Plan')).toHaveCount(1);
    });

    test('Shared subscription: validation, invitation, acceptance, payment and removal', async ({ page, browser }) => {
        const member = account('QA Member');

        const memberContext = await browser.newContext({
            baseURL: 'http://localhost:5174',
            timezoneId: 'Asia/Jerusalem'
        });

        const memberPage = await memberContext.newPage();

        try {
            await protect(memberPage);
            await register(memberPage, member);

            await createSubscription(page, 'Shared Plan', '12');

            let dialog = await details(page, 'Shared Plan');
            await assertResponsiveActions(page,
                dialog.locator('.form-dialog-actions').filter({
                    has: page.getByRole('button', { name: 'Send Invitation' })
                }),
                { dialog }
            );

            await dialog.locator('#participant-email').fill('not-an-email');

            await dialog.getByRole('button', { name: 'Send Invitation' }).click();

            await expect(dialog.getByText(
                'Please enter a valid email address.'
            )).toBeVisible();

            expect((await invite(page, dialog, member.email)).ok()).toBeTruthy();

            await expect(dialog.locator('.sub-details-price')).toHaveCount(2);

            const memberRow = dialog.locator('.sub-participant-row').filter({
                hasText: member.email
            });

            await expect(memberRow).toContainText('Pending');

            expect((await invite(page, dialog, member.email)).ok()).toBeFalsy();

            await expect(memberRow).toHaveCount(1);

            await selectDisplayCurrency(memberPage, 'USD');

            const memberDialog = await openTestInvitation(memberPage, 'Shared Plan');

            await expect(memberDialog.getByText('Your share')).toHaveCount(0);
            await expect(memberDialog.locator('.sub-details-price')
                .filter({ hasText: 'Estimated share' }))
                .toContainText('$6.00');
            await expect(memberDialog.getByText(
                'Split among 2 invited · billed among accepted'
            )).toBeVisible();
            await expect(memberDialog.locator('.sub-participant-row')
                .filter({ hasText: member.email }))
                .toContainText('~$6.00');

            await memberDialog.getByRole('button', {
                name: 'Accept Invitation'
            }).click();

            await expect(memberDialog.getByRole('button', {
                name: 'Mark as Paid'
            })).toBeVisible();

            await expect(memberDialog.getByText('Estimated share')).toHaveCount(0);
            await expect(memberDialog.locator('.sub-details-price')
                .filter({ hasText: 'Your share' }))
                .toContainText('$6.00');

            await memberDialog.getByRole('button', { name: 'Mark as Paid' }).click();
            await expect(memberDialog.getByRole('button', { name: 'Mark as Unpaid' }))
                .toBeVisible();

            await memberPage.reload();
            await expect(memberDialog).toBeVisible();

            await expect(memberDialog.getByText('Payment status: Paid')).toBeVisible();

            await memberDialog.getByRole('button', {
                name: 'Close',
                exact: true
            }).click();

            await expect(memberDialog).toBeHidden();

            await page.reload();
            await expect(dialog).toBeVisible();

            const acceptedMember = dialog.locator('.sub-participant-row')
                .filter({ hasText: member.email });

            await expect(acceptedMember).toContainText('Accepted');
            await expect(acceptedMember).toContainText('Paid');

            await acceptedMember.getByRole('button', { name: 'Remove' }).click();

            const confirm = page.getByRole('dialog', { name: 'Remove participant' });

            await expect(confirm).toBeVisible();
            await page.keyboard.press('Escape');
            await expect(confirm).toBeHidden();

            dialog = page.getByRole('dialog', { name: 'Shared Plan' });

            await expect(dialog).toBeVisible();

            await dialog.locator('.sub-participant-row')
                .filter({ hasText: member.email })
                .getByRole('button', { name: 'Remove' }).click();

            await confirm.getByRole('button', {
                name: 'Remove Participant'
            }).click();

            await expect(confirm).toBeHidden();
            await expect(dialog.getByText(member.email, { exact: true })).toHaveCount(0);

            await memberPage.reload();
            await expect(memberPage.getByRole('heading', {
                name: 'All subscriptions'
            })).toBeVisible();

            await expect(row(memberPage, 'Shared Plan')).toHaveCount(0);

            expect(browserErrors.get(memberPage)).toEqual([]);
        } finally {
            await memberContext.close();
        }
    });

    test('The dog walks along the timeline and an upcoming charge opens its details', async ({ page }) => {
        const dialog = await openAdd(page);
        await fillForm(page, dialog, 'Timeline Plan');
        await dialog.locator('#sub-billing-date').fill(await localDate(page, -3));
        await submitCreate(page, dialog, 'Timeline Plan');

        const timeline = page.getByRole('region', { name: 'Coming up' });
        const dot = timeline.getByRole('button', { name: /: Timeline Plan$/ });
        const charge = timeline.getByRole('button', { name: /^Timeline Plan/ });
        const dog = timeline.locator('.coming-up-dog');
        const dogPosition = () => dog.evaluate(element => element.offsetLeft);

        await expect(timeline.getByText('Nothing due')).toBeVisible();
        await expect(charge).toHaveCount(0);

        await dot.click();
        await expect(charge).toBeVisible();
        await expect(timeline.getByText('Nothing due')).toHaveCount(0);
        await expect.poll(dogPosition).toBeGreaterThan(20);

        await dot.click();
        await expect(charge).toHaveCount(0);
        await expect.poll(dogPosition).toBe(0);
        await expect(dog).not.toHaveClass(/is-walking/);

        await timeline.getByRole('button', { name: 'Next date' }).click();
        await charge.click();
        await expect(page.getByRole('dialog', { name: 'Timeline Plan', exact: true })).toBeVisible();
    });

    test('Category menu filters with the mouse and the keyboard', async ({ page }) => {
        await createSubscription(page, 'Menu Plan');

        const category = page.getByRole('combobox', { name: 'Filter by category' });
        const menu = page.getByRole('listbox');

        await category.click();
        await menu.getByRole('option', { name: 'Music' }).click();
        await expect(menu).toBeHidden();
        await expect(category).toHaveText('Music');
        await expect(row(page, 'Menu Plan')).toHaveCount(0);

        await category.press('ArrowDown');
        await category.press('Home');
        await category.press('Enter');
        await expect(category).toHaveText('Category');
        await expect(category).toHaveAttribute('value', 'ALL');
        await expect(row(page, 'Menu Plan')).toBeVisible();

        await category.click();
        await expect(menu).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();

        await category.click();
        await page.getByRole('heading', { name: 'Subscriptions', exact: true }).click();
        await expect(menu).toBeHidden();
    });

    test('Compact desktop dialog without unnecessary scrolling', async ({ page }) => {
        await page.setViewportSize({ width: 1280, height: 720 });

        await createSubscription(page, 'Desktop Layout');

        const dialog = await details(page, 'Desktop Layout');

        const dimensions = await dialog.evaluate(element => ({
            scrollHeight: element.scrollHeight,
            clientHeight: element.clientHeight,
            width: element.getBoundingClientRect().width
        }));

        expect(dimensions.width).toBeLessThanOrEqual(500);
        expect(dimensions.scrollHeight).toBeLessThanOrEqual(
            dimensions.clientHeight + 2
        );
    });

    test('Mobile modal stays inside the viewport', async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });

        const dialog = await openAdd(page);

        await assertResponsiveActions(page,
            dialog.locator('.form-dialog-actions'),
            { dialog, minButtons: 2 }
        );

        const bounds = await dialog.boundingBox();

        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
        expect(bounds.y).toBeGreaterThanOrEqual(0);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(844);

        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(dialog).toBeHidden();
    });

    test('Offer start date uses local date around midnight', async ({ page }) => {
        await page.clock.setFixedTime(
            new Date('2026-12-22T22:30:00Z')
        );

        const dialog = await openAdd(page);

        await dialog.locator('input[value="freeTrial"]').check();

        await expect(dialog.locator('#sub-offer-start'))
            .toHaveValue('2026-12-23');
    });
});


// Final shared subscription regression tests

async function withTestUser(browser, name, run) {
    const user = account(name);

    const context = await browser.newContext({
        baseURL: 'http://localhost:5174',
        timezoneId: 'Asia/Jerusalem'
    });

    const guestPage = await context.newPage();

    try {
        await protect(guestPage);
        await register(guestPage, user);

        await run(guestPage, user);

        expect(browserErrors.get(guestPage)).toEqual([]);
    } finally {
        await context.close();
    }
}

async function openTestInvitation(page, name) {
    await page.goto('/notifications');

    const invitation = page.locator('.wd-notification-card')
        .filter({ hasText: name })
        .filter({
            has: page.getByRole('button', {
                name: 'View subscription',
                exact: true
            })
        });

    await expect(invitation).toHaveCount(1);

    await invitation.getByRole('button', {
        name: 'View subscription',
        exact: true
    }).click();

    await expect(page).toHaveURL(/\/subscriptions(?:[?#]|$)/);

    const target = page.getByRole('region', {
        name: 'Pending subscription invitation',
        exact: true
    });

    const dialog = page.getByRole('dialog', {
        name,
        exact: true
    });

    await expect(target).toBeVisible();
    await expect(target.getByRole('heading', { name, exact: true })).toBeVisible();
    await expect(target).toHaveClass(/dashboard-invitation-highlight/);
    await expect(dialog).toHaveCount(0);

    await target.getByRole('button', {
        name: 'Review invitation',
        exact: true
    }).click();

    await expect(dialog).toBeVisible();

    return dialog;
}

test.describe('Final shared subscription regression', () => {
    test.beforeEach(async ({ page }) => {
        await protect(page);
        await register(page, account());
    });

    test.afterEach(async ({ page }) => {
        expect(browserErrors.get(page) || []).toEqual([]);
    });

    test('Owner edits and cancels shared subscription and member receives updated data',
        async ({ page, browser }) => {

        await withTestUser(browser, 'QA Member', async (memberPage, member) => {
            const name = 'Shared Update Plan';

            await selectDisplayCurrency(memberPage, 'USD');

            await createSubscription(page, name, '12');

            const ownerDialog = await details(page, name);

            expect((await invite(page, ownerDialog, member.email)).ok())
                .toBeTruthy();

            await expect(ownerDialog.locator('.sub-participant-row')
                .filter({ hasText: member.email }))
                .toContainText('Pending');

            await ownerDialog.getByRole('button', {
                name: 'Close',
                exact: true
            }).click();

            const memberDialog = await openTestInvitation(memberPage, name);

            await memberDialog.getByRole('button', {
                name: 'Accept Invitation'
            }).click();

            const share = memberDialog.locator('.sub-details-price')
                .filter({ hasText: 'Your share' });

            await expect(share).toContainText('$6.00');

            await action(page, name, 'Edit');

            const editDialog = page.getByRole('dialog');

            await editDialog.locator('#sub-price').fill('30');

            await editDialog.getByRole('button', {
                name: 'Save Changes'
            }).click();

            await expect(editDialog).toBeHidden();

            await memberPage.reload();

            await expect(memberDialog).toBeVisible();

            await expect(share).toContainText('$15.00');

            await expect(memberDialog.locator('.sub-details-price')
                .filter({ hasText: 'Total plan' }))
                .toContainText('$30.00');

            await action(page, name, 'Cancel subscription');

            const cancelDialog = page.getByRole('dialog', {
                name: 'Cancel Subscription'
            });

            await cancelDialog.getByRole('button', {
                name: 'Confirm Cancellation'
            }).click();

            await expect(cancelDialog).toBeHidden();
            await expect(row(page, name)).toContainText('Cancelled');

            await memberPage.reload();

            await expect(memberDialog.locator('.sub-badge--status'))
                .toHaveText('Canceled');

            await memberDialog.getByRole('button', {
                name: 'Close',
                exact: true
            }).click();

            await expect(row(memberPage, name)).toContainText('Cancelled');
        });
    });

    test('Declined invitation removes participant and preserves owner share',
        async ({ page, browser }) => {

        await withTestUser(browser, 'QA Declining Member', async (memberPage, member) => {
            const name = 'Decline Invitation Plan';

            await selectDisplayCurrency(page, 'USD');

            await createSubscription(page, name, '12');

            const ownerDialog = await details(page, name);

            expect((await invite(page, ownerDialog, member.email)).ok())
                .toBeTruthy();

            await expect(ownerDialog.locator('.sub-participant-row')
                .filter({ hasText: member.email }))
                .toContainText('Pending');

            const memberDialog = await openTestInvitation(memberPage, name);

            await memberDialog.getByRole('button', {
                name: 'Decline Invitation'
            }).click();

            await expect(memberDialog).toBeHidden();

            await memberPage.reload();

            await expect(row(memberPage, name)).toHaveCount(0);

            await page.reload();

            await expect(ownerDialog).toBeVisible();

            await expect(ownerDialog.locator('.sub-participant-row')
                .filter({ hasText: member.email }))
                .toHaveCount(0);

            await expect(ownerDialog.locator('.sub-details-price').last())
                .toContainText('$12.00');
        });
    });

    test('Member cannot edit or cancel owner subscription and stranger cannot view details',
        async ({ page, browser }) => {

        await withTestUser(browser, 'QA Limited Member', async (memberPage, member) => {
            const name = 'Restricted Plan';

            await createSubscription(page, name, '20');

            const ownerDialog = await details(page, name);

            const subscriptionId = new URL(page.url())
                .searchParams.get('subscriptionId');

            expect(subscriptionId).toBeTruthy();

            expect((await invite(page, ownerDialog, member.email)).ok())
                .toBeTruthy();

            const memberDialog = await openTestInvitation(memberPage, name);

            await memberDialog.getByRole('button', {
                name: 'Accept Invitation'
            }).click();

            await expect(memberDialog.getByRole('button', {
                name: 'Mark as Paid'
            })).toBeVisible();

            await expect(memberDialog.getByRole('button', {
                name: 'Send Invitation'
            })).toHaveCount(0);

            await memberDialog.getByRole('button', {
                name: 'Close',
                exact: true
            }).click();

            await row(memberPage, name)
                .locator('td').last()
                .locator('button, summary').first()
                .click();

            await expect(memberPage.getByRole('button', {
                name: 'Edit',
                exact: true
            })).toHaveCount(0);

            await expect(memberPage.getByRole('button', {
                name: 'Cancel subscription',
                exact: true
            })).toHaveCount(0);

            await withTestUser(browser, 'QA Stranger', async (strangerPage) => {
                const responsePromise = apiResponse(
                    strangerPage,
                    'GET',
                    `/subscriptions/${subscriptionId}`
                );

                await strangerPage.goto(
                    `/subscriptions?subscriptionId=${subscriptionId}`
                );

                const response = await responsePromise;

                expect([403, 404]).toContain(response.status());

                await expect(strangerPage.getByRole('dialog', {
                    name: 'Subscription Details'
                })).toBeVisible();

                await expect(strangerPage.locator('.sub-details-price'))
                    .toHaveCount(0);

                await expect(row(strangerPage, name)).toHaveCount(0);
            });
        });
    });
});
test.describe('Shared subscription error localization', () => {
    const cases = [
        {
            language: 'he',
            code: 'BUSINESS_RULE_VIOLATION',
            status: 422,
            message: 'לא ניתן להוסיף משתתפים למנוי שבוטל'
        },
        {
            language: 'en',
            code: 'BUSINESS_RULE_VIOLATION',
            status: 422,
            message: 'Cannot add participants to a canceled subscription'
        },
        {
            language: 'he',
            code: 'VALIDATION_ERROR',
            status: 400,
            message: 'כתובת האימייל אינה תקינה',
            validation: true
        },
        {
            language: 'en',
            code: 'VALIDATION_ERROR',
            status: 400,
            message: 'Invalid email address',
            validation: true
        },
        {
            language: 'en',
            code: 'BUSINESS_RULE_VIOLATION',
            status: 422,
            message: 'Subscription "מנוי משפחתי" is cancelled'
        }
    ];

    for (const [index, data] of cases.entries()) {
        test(`preserves detailed ${data.language} error ${index + 1}`, async ({ page }) => {
            await protect(page);
            await register(page, account());

            const name = 'מנוי משפחתי';

            await createSubscription(page, name, '12');

            const switcher = page.locator('.wd-language-switcher button');

            await chooseOption(switcher, data.language);

            await expect(page.locator('html'))
                .toHaveAttribute('lang', data.language);

            const dialog = await details(page, name);

            await page.route(
                '**/api/v1/subscriptions/*/participants',
                async route => {
                    if (route.request().method() !== 'POST') {
                        await route.fallback();
                        return;
                    }

                    await route.fulfill({
                        status: data.status,
                        contentType: 'application/json',
                        body: JSON.stringify({
                            success: false,
                            error: {
                                code: data.code,
                                message: data.validation
                                    ? 'Invalid input'
                                    : data.message,
                                details: data.validation
                                    ? [{ field: 'email', message: data.message }]
                                    : []
                            }
                        })
                    });
                }
            );

            const input = dialog.locator('#participant-email');

            await input.fill(account('QA Participant').email);

            const responsePromise = apiResponse(
                page, 'POST', '/participants'
            );

            await input.locator('xpath=ancestor::form[1]')
                .locator('button[type="submit"]')
                .click();

            const response = await responsePromise;

            expect(response.status()).toBe(data.status);

            expect(response.request().headers()['accept-language'])
                .toBe(data.language);

            await expect(dialog.getByText(data.message, {
                exact: true
            })).toBeVisible();

            await expect(input).toBeEnabled();
            await expect(dialog).toBeVisible();

            expect(browserErrors.get(page)).toEqual([]);
        });
    }
});

test('redesigned dashboard and timeline follow the saved language without changing the service name', async ({ page }) => {
    await protect(page);
    await register(page, account());

    const name = 'מנוי Family';
    const dialog = await openAdd(page);
    await fillForm(page, dialog, name);
    await dialog.locator('#sub-billing-date').fill(await localDate(page, -3));
    await submitCreate(page, dialog, name);

    const switcher = page.locator('.wd-language-switcher button');
    await chooseOption(switcher, 'he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'מנויים', exact: true })).toBeVisible();
    await expect(row(page, name)).toBeVisible();

    const timeline = page.getByRole('region', { name: 'בקרוב' });
    await expect(timeline.getByText('שלושת השבועות הקרובים')).toBeVisible();
    await timeline.getByRole('button', { name: 'התאריך הבא' }).click();
    await expect(timeline.locator('.coming-up-event').getByText(name, { exact: true })).toBeVisible();

    const sort = page.getByRole('combobox', { name: 'מיון מנויים' });
    await sort.click();
    await page.getByRole('option', { name: 'שם: סדר עולה' }).click();
    await expect(sort).toHaveText('מיון');
    await expect(sort).toHaveAttribute('value', 'name:asc');

    await chooseOption(switcher, 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('region', { name: 'Coming up' })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Sort subscriptions' })).toHaveText('Sort');
    await expect(page.getByRole('combobox', { name: 'Sort subscriptions' })).toHaveAttribute('value', 'name:asc');
    await expect(row(page, name)).toBeVisible();
    expect(browserErrors.get(page)).toEqual([]);
});

test('Monthly cost breakdown: real API, totals and navigation', async ({ page }) => {
    await protect(page);
    await register(page, account());

    const card = page.locator('.monthly-cost-card');
    const openBreakdown = card.locator('.monthly-cost-open');
    const dialog = page.getByRole('dialog', {
        name: 'Cost breakdown',
        exact: true
    });

    const money = text =>
        Math.round(Number(text.replace(/[^\d.]/g, '')) * 100);

    // Empty account.
    await expect(card.locator('.highlight-total')).toContainText('0.00');
    await expect(openBreakdown).toBeEnabled();

    await openBreakdown.click();
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.monthly-breakdown-row')).toHaveCount(0);
    await expect(dialog.locator('.monthly-breakdown-empty')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Create a daily subscription using the real backend.
    const dailyName = 'QA Monthly Daily';
    let form = await openAdd(page);

    await fillForm(page, form, dailyName, '3', 'daily');
    await chooseOption(form.locator('#sub-currency'), 'ILS');

    const billingDate = await localDate(page);
    await form.locator('#sub-billing-date').fill(billingDate);

    await submitCreate(page, form, dailyName);

    // Create a monthly subscription.
    const monthlyName = 'QA Monthly Fixed';
    form = await openAdd(page);

    await fillForm(page, form, monthlyName, '25', 'monthly');
    await chooseOption(form.locator('#sub-currency'), 'ILS');
    await form.locator('#sub-billing-date').fill(billingDate);

    await submitCreate(page, form, monthlyName);

    const [year, month, day] = billingDate.split('-').map(Number);
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const dailyCharges = daysInMonth - day + 1;

    const expectedDaily = dailyCharges * 300;
    const expectedMonthly = 2500;
    const expectedTotal = expectedDaily + expectedMonthly;

    await expect.poll(async () =>
        money(await card.locator('.highlight-total').innerText())
    ).toBe(expectedTotal);

    await expect(card.locator('.monthly-cost-date')).toHaveCount(2);
    await expect(card.locator('.monthly-cost-date').first()).not.toBeEmpty();
    await expect(card.locator('.monthly-cost-date').last()).toContainText('Today');

    // Compare elapsed and remaining amounts to the total.
    const values = card.locator('.monthly-cost-values strong');
    await expect(values).toHaveCount(2);

    const paid = money(await values.nth(0).innerText());
    const remaining = money(await values.nth(1).innerText());

    expect(paid + remaining).toBe(expectedTotal);

    const progress = Number(await card.getByRole('progressbar')
        .getAttribute('aria-valuenow'));

    expect(progress).toBeCloseTo(paid / expectedTotal * 100, 0);

    // Verify the popup uses the same totals.
    await openBreakdown.click();
    await expect(dialog).toBeVisible();

    const rows = dialog.locator('.monthly-breakdown-row');
    await expect(rows).toHaveCount(2);

    const dailyRow = rows.filter({ hasText: dailyName });
    const monthlyRow = rows.filter({ hasText: monthlyName });

    expect(money(await dailyRow.locator(
        '.monthly-breakdown-amount'
    ).innerText())).toBe(expectedDaily);

    expect(money(await monthlyRow.locator(
        '.monthly-breakdown-amount'
    ).innerText())).toBe(expectedMonthly);

    await expect(dailyRow.locator(
        '.monthly-breakdown-calculation'
    )).toContainText(String(dailyCharges));

    await expect(dialog.locator('.dashboard-service-icon')).toHaveCount(2);

    const amounts = await dialog.locator(
        '.monthly-breakdown-amount'
    ).allTextContents();

    expect(amounts.reduce((sum, amount) =>
        sum + money(amount), 0
    )).toBe(expectedTotal);

    expect(money(await dialog.locator(
        '.monthly-breakdown-total strong'
    ).last().innerText())).toBe(expectedTotal);


    // Monthly breakdown filter isolation.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.goto('/subscriptions?q=' + encodeURIComponent(monthlyName));

    await expect(row(page, monthlyName)).toBeVisible();
    await expect(row(page, dailyName)).toHaveCount(0);

    await expect.poll(async () =>
        money(await card.locator('.highlight-total').innerText())
    ).toBe(expectedTotal);

    await openBreakdown.click();
    await expect(dialog).toBeVisible();
    await expect(rows).toHaveCount(2);

    // Navigate from the popup to the subscription.
    await dailyRow.getByRole('button', {
        name: dailyName
    }).click();

    await expect(dialog).toBeHidden();
    await expect(row(page, dailyName)).toBeVisible();
    await expect(row(page, dailyName)).toBeInViewport();
    await expect(row(page, dailyName))
        .toHaveClass(/dashboard-row-notification-highlight/);

    // Reopening and closing must not change the summary.
    await openBreakdown.click();
    await expect(dialog).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    expect(money(await card.locator(
        '.highlight-total'
    ).innerText())).toBe(expectedTotal);

    expect(browserErrors.get(page)).toEqual([]);
});
