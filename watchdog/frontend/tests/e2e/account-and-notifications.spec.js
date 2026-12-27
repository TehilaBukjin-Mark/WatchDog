import { assertResponsiveActions } from './helpers/dialog-layout.js';
import { test, expect } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

// The test reads and writes the temporary E2E database directly, for data that
// only the scheduler or an email would create.
const require = createRequire(new URL('../../../backend/package.json', import.meta.url));
const mongoose = require('mongoose');

const api = 'http://localhost:5002/api/v1';
const password = 'WatchDogTest!2026';
const newPassword = 'ChangedPassword!2027';
const { ObjectId } = mongoose.Types;

let db;

test.beforeAll(async () => {
    const dbName = process.env.WATCHDOG_E2E_RUN_DB;
    expect(dbName).toMatch(/^watchdog_e2e_[0-9a-f]{32}$/);

    await mongoose.connect(`mongodb://127.0.0.1:27017/${dbName}`);
    db = mongoose.connection.db;
});

test.afterAll(() => mongoose.disconnect());

test.beforeEach(async ({ page }) => {
    page.browserErrors = [];
    page.on('pageerror', error => page.browserErrors.push(error.message));
});

test.afterEach(async ({ page }) => {
    expect(page.browserErrors).toEqual([]);
});

async function createUser(request, name = 'QA User') {
    const email = `qa-${randomUUID()}@example.com`;
    const response = await request.post(`${api}/auth/register`, {
        data: { name, email, password }
    });
    expect(response.ok()).toBeTruthy();

    const { data } = await response.json();
    return { name, email, token: data.token, id: data.user._id ?? data.user.id };
}

async function signIn(page, user) {
    await page.goto('/login');
    await page.evaluate(token => localStorage.setItem('watchdog_token', token), user.token);
}

function canLogIn(request, email, value) {
    return request.post(`${api}/auth/login`, { data: { email, password: value } })
        .then(response => response.ok());
}

test.describe('Entering WatchDog', () => {
    const splash = page => page.locator('.entry-splash');

    test('The dog appears on the main page, then lets the page be used', async ({ page, request }) => {
        await signIn(page, await createUser(request));
        await page.goto('/subscriptions');

        await expect(splash(page)).toBeVisible();
        await expect(splash(page)).toContainText('Sniffing out your subscriptions...');
        await expect(splash(page)).toHaveCount(0);
        await expect(page.getByRole('heading', { name: 'All subscriptions' })).toBeVisible();
    });

    test('The dog appears once: not when moving between pages, and not after a refresh', async ({ page, request }) => {
        await page.addInitScript(() => {
            window.dogs = 0;
            new MutationObserver(records => records.forEach(({ addedNodes }) =>
                addedNodes.forEach(node => {
                    if (node.querySelector?.('.dog-loading')) window.dogs += 1;
                })
            )).observe(document, { childList: true, subtree: true });
        });
        const dogs = () => page.evaluate(() => window.dogs);
        const heading = page.getByRole('heading', { name: 'All subscriptions' });

        // Being sent to sign in does not use up the greeting
        await page.goto('/subscriptions');
        await expect(page).toHaveURL(/\/login/);

        await signIn(page, await createUser(request));
        await page.goto('/subscriptions');
        await expect(splash(page)).toBeVisible();
        await expect(splash(page)).toHaveCount(0);
        const first = await dogs();
        expect(first).toBeGreaterThan(0);

        for (const name of ['Products', 'Profile']) {
            await page.getByRole('link', { name }).last().click();
            await expect(heading).toHaveCount(0);
            await page.getByRole('link', { name: 'Subscriptions' }).last().click();
            await expect(heading).toBeVisible();
        }
        expect(await dogs()).toBe(first);

        await page.reload();
        await expect(heading).toBeVisible();
        expect(await dogs()).toBe(0);
    });

    test('The dog stays while a slow session check is running', async ({ page, request }) => {
        await signIn(page, await createUser(request));

        let release;
        const held = new Promise(resolve => { release = resolve; });
        await page.route('**/users/me', async route => {
            if (route.request().method() === 'GET') await held;
            await route.continue();
        });

        await page.goto('/subscriptions');
        await page.waitForTimeout(2500);
        await expect(splash(page)).toBeVisible();

        release();
        await expect(splash(page)).toHaveCount(0);
    });

    test('Other pages open without the dog, and so does moving between pages', async ({ page, request }) => {
        await signIn(page, await createUser(request));
        await page.addInitScript(() => {
            new MutationObserver(() => {
                if (document.querySelector('.entry-splash')) window.sawSplash = true;
            }).observe(document, { childList: true, subtree: true });
        });

        for (const path of ['products', 'notifications', 'profile']) {
            await page.goto(`/${path}`);
            await expect(page.getByRole('navigation').last()).toBeVisible();
            expect(await page.evaluate(() => window.sawSplash)).toBeUndefined();
        }

        await page.getByRole('link', { name: 'Subscriptions' }).click();
        await expect(page.getByRole('heading', { name: 'All subscriptions' })).toBeVisible();
        expect(await page.evaluate(() => window.sawSplash)).toBeUndefined();
    });
});

test.describe('Moving between pages', () => {
    const LOADERS = '.loading, .dog-loading, .wd-product-skeleton, .wd-notification-loading';

    async function watchLoaders(page) {
        await page.evaluate(selector => {
            window.loaders = [];
            new MutationObserver(() => {
                const found = document.querySelector(selector);
                if (found) window.loaders.push(`${location.pathname} ${found.className}`);
            }).observe(document, { childList: true, subtree: true });
        }, LOADERS);
    }

    async function visit(page, name) {
        await page.getByRole('link', { name }).last().click();
        await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}`));
    }

    test('No page shows a loading state, even when the server is slow', async ({ page, request }) => {
        await signIn(page, await createUser(request));
        await page.goto('/subscriptions');
        await expect(page.getByRole('heading', { name: 'All subscriptions' })).toBeVisible();
        await expect(page.locator('.entry-splash')).toHaveCount(0);
        await page.waitForLoadState('networkidle');
        await watchLoaders(page);

        // Every answer from here on takes two seconds, and nothing waits for it
        await page.route(`${api}/**`, async route => {
            await new Promise(resolve => { setTimeout(resolve, 2000); });
            await route.continue().catch(() => {});
        });

        await visit(page, 'Products');
        await expect(page.getByRole('heading', { name: 'No products yet' })).toBeVisible({ timeout: 700 });
        await visit(page, 'Notifications');
        await expect(page.getByRole('heading', { name: 'No new notifications' })).toBeVisible({ timeout: 700 });
        await visit(page, 'Profile');
        await visit(page, 'Subscriptions');
        await expect(page.getByRole('heading', { name: 'All subscriptions' })).toBeVisible({ timeout: 700 });

        expect(await page.evaluate(() => window.loaders)).toEqual([]);
        await page.unrouteAll({ behavior: 'ignoreErrors' });
    });

    test('A page opened again shows what changed meanwhile', async ({ page, request }) => {
        const user = await createUser(request);
        await signIn(page, user);
        await page.goto('/products');
        await expect(page.getByRole('heading', { name: 'No products yet' })).toBeVisible();

        await visit(page, 'Subscriptions');
        await db.collection('products').insertOne({
            userId: new ObjectId(user.id),
            name: 'New toaster',
            purchaseDate: new Date(),
            warrantyMonths: 12,
            warrantyEndDate: new Date(Date.now() + 300 * 86400000),
            documents: [],
            createdAt: new Date(),
            updatedAt: new Date()
        });
        await visit(page, 'Products');
        await expect(page.getByText('New toaster')).toBeVisible();
    });

    test('Another account on the same screen never sees the previous data', async ({ page, request }) => {
        const first = await createUser(request);
        const second = await createUser(request);
        const response = await request.post(`${api}/subscriptions`, {
            headers: { Authorization: `Bearer ${first.token}` },
            data: {
                name: 'Private Plan', category: 'Other', price: 5, currency: 'ILS',
                frequency: 'monthly', originalBillingDate: new Date().toISOString().slice(0, 10)
            }
        });
        expect(response.ok(), await response.text()).toBeTruthy();

        await signIn(page, first);
        await page.goto('/profile');
        await visit(page, 'Subscriptions');
        await expect(page.getByText('Private Plan', { exact: true }).first()).toBeVisible();
        await visit(page, 'Profile');
        await page.getByRole('main').getByRole('button', { name: 'Log out' }).click();
        await expect(page).toHaveURL(/\/login/);

        await page.evaluate(() => {
            window.leaked = false;
            new MutationObserver(() => {
                if (document.body.innerText.includes('Private Plan')) window.leaked = true;
            }).observe(document, { childList: true, subtree: true });
        });
        await page.locator('#login-email').fill(second.email);
        await page.locator('input[type="password"]').fill(password);
        await page.getByRole('main').locator('button[type="submit"]').click();
        await expect(page).toHaveURL(/\/(subscriptions|profile)/);
        await visit(page, 'Subscriptions');
        await expect(page.getByRole('heading', { name: 'All subscriptions' })).toBeVisible();
        expect(await page.evaluate(() => window.leaked)).toBe(false);
    });
});

test.describe('Notifications', () => {
    async function seed(request) {
        const user = await createUser(request);
        const userId = new ObjectId(user.id);
        const headers = { Authorization: `Bearer ${user.token}` };

        const response = await request.post(`${api}/subscriptions`, {
            headers,
            data: {
                name: 'Music Box',
                category: 'Music',
                price: 20,
                currency: 'ILS',
                frequency: 'monthly',
                originalBillingDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10)
            }
        });
        expect(response.ok(), await response.text()).toBeTruthy();
        const { data } = await response.json();
        const subscription = data.subscription ?? data;

        const product = await db.collection('products').insertOne({
            userId,
            name: 'Kettle',
            purchaseDate: new Date(),
            warrantyMonths: 12,
            warrantyEndDate: new Date(Date.now() + 10 * 86400000),
            documents: [],
            createdAt: new Date(),
            updatedAt: new Date()
        });

        const item = (title, type, message, entity, entityType, isRead = false) => ({
            userId, type, title, message, isRead,
            emailSent: false,
            relatedEntityId: entity,
            relatedEntityType: entityType,
            createdAt: new Date()
        });

        await db.collection('notifications').deleteMany({ userId });
        await db.collection('notifications').insertMany([
            item('Charge soon', 'SubscriptionBilling', 'Music Box will charge ILS 20',
                new ObjectId(subscription._id ?? subscription.id), 'Subscription'),
            item('Warranty ending', 'WarrantyExpiring', 'Kettle warranty ends soon',
                product.insertedId, 'Product'),
            item('Old news', 'SubscriptionBilling', 'Something you already read',
                null, null, true)
        ]);

        return { user, userId };
    }

    const card = (page, title) => page.locator('.wd-notification-card').filter({ hasText: title });
    const cards = page => page.locator('.wd-notification-card');

    async function open(page, request) {
        const seeded = await seed(request);
        await signIn(page, seeded.user);
        await page.goto('/notifications');
        await expect(cards(page)).toHaveCount(3);
        return seeded;
    }

    test('Category and read filters work together', async ({ page, request }) => {
        await open(page, request);
        await expect(page.getByText('3 notifications, 2 unread')).toBeVisible();
        await expect(card(page, 'Charge soon')).toContainText('₪20');

        await page.getByRole('button', { name: 'Unread', exact: true }).click();
        await expect(cards(page)).toHaveCount(2);

        await page.getByRole('button', { name: 'Read', exact: true }).click();
        await expect(cards(page)).toHaveCount(1);
        await expect(card(page, 'Old news')).toBeVisible();

        await page.getByRole('button', { name: 'Products & Warranties', exact: true }).click();
        await expect(cards(page)).toHaveCount(0);
        await page.getByRole('button', { name: 'View All Notifications' }).click();
        await expect(cards(page)).toHaveCount(3);

        await page.getByRole('button', { name: 'Products & Warranties', exact: true }).click();
        await expect(cards(page)).toHaveCount(1);
        await expect(card(page, 'Warranty ending')).toBeVisible();
    });

    test('Read and unread are saved, one by one and all together', async ({ page, request }) => {
        await open(page, request);

        await card(page, 'Charge soon').getByRole('button', { name: 'Mark as read' }).click();
        await expect(page.getByText('3 notifications, 1 unread')).toBeVisible();
        await card(page, 'Old news').getByRole('button', { name: 'Mark as unread' }).click();
        await expect(page.getByText('3 notifications, 2 unread')).toBeVisible();

        await page.reload();
        await expect(card(page, 'Charge soon').getByRole('button', { name: 'Mark as unread' })).toBeVisible();
        await expect(card(page, 'Old news').getByRole('button', { name: 'Mark as read' })).toBeVisible();

        const markAll = page.getByRole('button', { name: 'Mark all as read' });
        await markAll.click();
        await expect(page.getByText('3 notifications', { exact: true })).toBeVisible();
        await expect(markAll).toBeDisabled();

        await page.reload();
        await expect(cards(page)).toHaveCount(3);
        await expect(page.getByRole('button', { name: 'Mark as read', exact: true })).toHaveCount(0);
    });

    for (const [title, button, url, target] of [
        ['Charge soon', 'View subscription', /\/subscriptions/, 'tr.dashboard-row-notification-highlight'],
        ['Warranty ending', 'View product', /\/products/, '.product-card--notification-highlight']
    ]) {
        test(`"${button}" opens the page with the item in steady green`, async ({ page, request }) => {
            await open(page, request);
            await card(page, title).getByRole('button', { name: button }).click();
            await expect(page).toHaveURL(url);

            const item = page.locator(target);
            await expect(item).toHaveCount(1);
            await expect(item).toContainText(title === 'Charge soon' ? 'Music Box' : 'Kettle');
            await expect(item).toBeInViewport();

            const painted = title === 'Charge soon' ? item.locator('td').first() : item;
            await expect(painted).toHaveCSS('background-color', 'rgb(225, 236, 217)');
            await expect(painted).toHaveCSS('animation-name', 'none');
        });
    }

    test('Delete one, then clear all after confirming', async ({ page, request }) => {
        const { userId } = await open(page, request);

        await card(page, 'Old news').getByRole('button', { name: /^Delete Notification/ }).click();
        await expect(cards(page)).toHaveCount(2);

        await page.getByRole('button', { name: 'Clear all', exact: true }).click();
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(cards(page)).toHaveCount(2);

        await page.getByRole('button', { name: 'Clear all', exact: true }).click();
        await dialog.getByRole('button', { name: /clear|delete/i }).last().click();
        await expect(page.getByRole('heading', { name: 'No new notifications' })).toBeVisible();
        expect(await db.collection('notifications').countDocuments({ userId })).toBe(0);
    });

    test('A failed load can be retried, and a failed change is not shown as saved', async ({ page, request }) => {
        const { user } = await seed(request);
        await signIn(page, user);

        let failing = true;
        await page.route('**/api/v1/notifications**', route => (
            failing ? route.abort() : route.continue()
        ));
        await page.goto('/notifications');
        await expect(page.getByRole('heading', { name: 'Failed to load notifications' })).toBeVisible();

        failing = false;
        await page.getByRole('button', { name: 'Try Again' }).click();
        await expect(cards(page)).toHaveCount(3);

        failing = true;
        await card(page, 'Charge soon').getByRole('button', { name: 'Mark as read' }).click();
        await expect(page.locator('.toast')).toBeVisible();
        await expect(page.getByText('3 notifications, 2 unread')).toBeVisible();
    });
});

test.describe('Profile and account', () => {
    async function openProfile(page, request) {
        const user = await createUser(request);
        await signIn(page, user);
        await page.goto('/profile');
        await expect(page.locator('#profile-name')).toHaveValue(user.name);
        return user;
    }

    test('Name and email reminders are validated and saved', async ({ page, request }) => {
        await openProfile(page, request);
        const save = page.getByRole('button', { name: 'Save changes' });
        // This is a card-header action, not a modal footer.
        const originalViewport = page.viewportSize();

        for (const width of [1440, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 844 });
            await expect(save).toBeVisible();
            await save.scrollIntoViewIfNeeded();

            const bounds = await save.boundingBox();

            expect(bounds.x).toBeGreaterThanOrEqual(-1);
            expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
            expect(bounds.height).toBeGreaterThanOrEqual(24);
            expect(bounds.height).toBeLessThanOrEqual(56);

            await expect.poll(() => page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth
            )).toBeLessThanOrEqual(1);
        }

        if (originalViewport) await page.setViewportSize(originalViewport);

        await page.locator('#profile-name').fill('A');
        await save.click();
        await expect(page.getByText(/Full name must contain between/)).toBeVisible();

        await page.locator('#profile-name').fill('Renamed User');
        const reminders = page.getByRole('switch', { name: 'Email reminders' })
            .or(page.getByRole('checkbox', { name: 'Email reminders' }));
        await expect(reminders).toBeChecked();
        await reminders.click({ force: true });
        await expect(page.getByText(/Select Save changes above/)).toBeVisible();
        await save.click();
        await expect(page.locator('.status-banner--success')).toBeVisible();

        await page.reload();
        await expect(page.locator('#profile-name')).toHaveValue('Renamed User');
        await expect(reminders).not.toBeChecked();
    });

    test('Change password: every rule, then the new one works and the old does not', async ({ page, request }) => {
        const user = await openProfile(page, request);
        await page.getByRole('button', { name: 'Change password' }).click();
        const dialog = page.getByRole('dialog', { name: 'Change password' });
        await assertResponsiveActions(page,
            dialog.locator('.password-dialog-actions'),
            { dialog, minButtons: 2 }
        );

        const attempt = async (current, next, repeat) => {
            await dialog.locator('#current-password').fill(current);
            await dialog.locator('#new-password').fill(next);
            await dialog.locator('#confirm-new-password').fill(repeat);
            await dialog.getByRole('button', { name: 'Update password' }).click();
        };

        await attempt('', newPassword, newPassword);
        await expect(dialog.getByText('Current password is required.')).toBeVisible();
        await attempt(password, 'short', 'short');
        await expect(dialog.getByText(/New password must be at least/)).toBeVisible();
        await attempt(password, password, password);
        await expect(dialog.getByText(/must be different from the current password/)).toBeVisible();
        await attempt(password, newPassword, `${newPassword}x`);
        await expect(dialog.getByText('New passwords do not match.')).toBeVisible();
        await attempt('WrongPassword!1', newPassword, newPassword);
        await expect(dialog.getByText(/current password is incorrect/i)).toBeVisible();

        await attempt(password, newPassword, newPassword);
        await expect(dialog).toBeHidden();
        await expect(page.locator('.status-banner--success')).toBeVisible();

        expect(await canLogIn(request, user.email, newPassword)).toBe(true);
        expect(await canLogIn(request, user.email, password)).toBe(false);
    });

    test('Change email: request it, then the link in the email confirms it once', async ({ page, request }) => {
        const user = await openProfile(page, request);
        const newEmail = `new-${randomUUID()}@example.com`;

        await page.getByRole('button', { name: 'Change email address' }).click();
        const dialog = page.getByRole('dialog', { name: 'Change email address' });
        const send = dialog.getByRole('button', { name: 'Request email change' });
        await assertResponsiveActions(page,
            dialog.locator('.form-dialog-actions, .confirmation-actions, .wd-form-actions')
                .filter({
                    has: page.getByRole('button', { name: 'Request email change' })
                }),
            { dialog }
        );

        await dialog.locator('#new-email').fill('not-an-email');
        await send.click();
        await expect(dialog.getByText('Please enter a valid new email address.')).toBeVisible();
        await dialog.locator('#new-email').fill(user.email);
        await send.click();
        await expect(dialog.getByText(/must be different from your current email/)).toBeVisible();

        await dialog.locator('#new-email').fill(newEmail);
        await dialog.locator('#email-change-password').fill(password);
        await send.click();

        // There is no mail server here: the request is kept, and the failure is shown
        await expect(dialog.getByRole('alert')).toBeVisible();
        await page.reload();
        await expect(page.getByText(`Pending verification for ${newEmail}`)).toBeVisible();

        // Only a hash is stored, so stand in for the link that was emailed
        const token = randomUUID();
        const changed = await db.collection('users').updateOne(
            { email: user.email, pendingEmail: newEmail },
            { $set: { emailVerificationToken: createHash('sha256').update(token).digest('hex') } }
        );
        expect(changed.modifiedCount).toBe(1);

        await page.goto(`/verify-email-change?token=${token}`);
        await expect(page.getByText(`Your email is now ${newEmail}.`)).toBeVisible();
        expect(await canLogIn(request, newEmail, password)).toBe(true);
        expect(await canLogIn(request, user.email, password)).toBe(false);

        await page.goto(`/verify-email-change?token=${token}`);
        await expect(page.getByText(/invalid or has expired/)).toBeVisible();
    });

    test('Forgot and reset password: the link works once', async ({ page, request }) => {
        const user = await createUser(request);

        await page.goto('/forgot-password');
        await page.getByRole('textbox').fill('not-an-email');
        await page.getByRole('main').getByRole('button').click();
        await expect(page.getByText('Please enter a valid email address.')).toBeVisible();

        // The same answer whether or not the address exists
        for (const email of [`missing-${randomUUID()}@example.com`, user.email]) {
            await page.goto('/forgot-password');
            await page.getByRole('textbox').fill(email);
            await page.getByRole('main').getByRole('button').click();
            await expect(page.getByText('If the email exists, a password reset link has been sent')).toBeVisible();
        }

        const token = randomUUID();
        const changed = await db.collection('users').updateOne(
            { email: user.email, resetPasswordToken: { $type: 'string' } },
            { $set: { resetPasswordToken: createHash('sha256').update(token).digest('hex') } }
        );
        expect(changed.modifiedCount).toBe(1);

        const reset = async (value, repeat = value) => {
            await page.locator('#reset-new-password').fill(value);
            await page.locator('#reset-confirm-password').fill(repeat);
            await page.getByRole('button', { name: 'Reset Password' }).click();
        };

        await page.goto(`/reset-password?token=${token}`);
        await reset('short');
        await expect(page.getByText(/New password must be at least/)).toBeVisible();
        await reset(newPassword, `${newPassword}x`);
        await expect(page.getByText('Passwords do not match.')).toBeVisible();
        await reset(newPassword);
        await expect(page.getByText('Password reset successfully')).toBeVisible();

        expect(await canLogIn(request, user.email, newPassword)).toBe(true);
        expect(await canLogIn(request, user.email, password)).toBe(false);

        await page.goto(`/reset-password?token=${token}`);
        await reset('AnotherPassword!3');
        await expect(page.getByText(/invalid or has expired/)).toBeVisible();
    });

    test('A link without a token explains the problem', async ({ page }) => {
        await page.goto('/reset-password');
        await expect(page.getByText(/reset link is invalid or incomplete/)).toBeVisible();
        await page.goto('/verify-email-change');
        await expect(page.getByText('Verification link is missing or invalid.')).toBeVisible();
    });

    test('Log out protects every page, and an expired session asks to sign in', async ({ page, request }) => {
        const user = await openProfile(page, request);
        await page.getByRole('main').getByRole('button', { name: 'Log out' }).click();
        await expect(page).toHaveURL(/\/login/);

        for (const path of ['subscriptions', 'products', 'notifications', 'profile']) {
            await page.goto(`/${path}`);
            await expect(page).toHaveURL(/\/login/);
        }

        await signIn(page, { ...user, token: 'not-a-real-token' });
        await page.goto('/subscriptions');
        await expect(page).toHaveURL(/\/login/);
        expect(await page.evaluate(() => localStorage.getItem('watchdog_token'))).toBeNull();
    });
});

for (const width of [375, 768, 1269]) {
    test(`No page scrolls sideways at ${width}px`, async ({ page, request }) => {
        await page.setViewportSize({ width, height: 800 });
        await signIn(page, await createUser(request));

        for (const path of ['subscriptions', 'products', 'notifications', 'profile']) {
            await page.goto(`/${path}`);
            await expect(page.locator('.page-container').locator('h1, h2').first()).toBeVisible();
            expect(await page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
        }
    });
}
