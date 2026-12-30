import { assertResponsiveActions } from './helpers/dialog-layout.js';
import { chooseOption } from './helpers/dropdown.js';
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
        const dialog = page.getByRole('dialog');
        await expect(dialog).toContainText('Old news');
        await dialog.getByRole('button', { name: 'Cancel' }).click();
        await expect(dialog).toBeHidden();
        await expect(cards(page)).toHaveCount(3);

        await card(page, 'Old news').getByRole('button', { name: /^Delete Notification/ }).click();
        await dialog.getByRole('button', { name: 'Yes, Delete' }).click();
        await expect(cards(page)).toHaveCount(2);

        await page.getByRole('button', { name: 'Clear all', exact: true }).click();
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
            dialog.locator('.form-dialog-actions'),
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
        await page.getByRole('button', { name: 'Send Reset Link' }).click();
        await expect(page.getByText('Please enter a valid email address.')).toBeVisible();

        // The same answer whether or not the address exists
        for (const email of [`missing-${randomUUID()}@example.com`, user.email]) {
            await page.goto('/forgot-password');
            await page.getByRole('textbox').fill(email);
            await page.getByRole('button', { name: 'Send Reset Link' }).click();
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

test.describe('Avatar personalization', () => {
    const picker = page => page.locator('.avatar-picker');
    const profileImage = page => page.locator('.profile-avatar img');

    const headers = user => ({
        Authorization: `Bearer ${user.token}`,
    });

    async function profile(request, user) {
        const response = await request.get(`${api}/users/me`, {
            headers: headers(user),
        });

        expect(response.ok()).toBeTruthy();
        const { data } = await response.json();
        return data.user ?? data;
    }

    async function showPicker(page) {
        await page.getByRole('button', {
            name: 'Change avatar',
            exact: true,
        }).click();

        await expect(picker(page)).toBeVisible();
    }

    test('Avatar persists across refresh, login and authenticated screens', async ({ page, request }) => {
        const user = await createUser(request);
        await signIn(page, user);
        await page.goto('/profile');

        await expect(profileImage(page)).toHaveAttribute('src', /green-cap-dog/);

        await showPicker(page);

        await expect(picker(page).getByRole('button', {
            name: 'The Original',
            exact: true,
        })).toHaveAttribute('aria-pressed', 'true');

        await expect(picker(page).getByRole('button', {
            name: 'Save avatar',
        })).toBeDisabled();

        await picker(page).getByRole('button', {
            name: 'The Blue Dog',
            exact: true,
        }).click();

        await picker(page).getByRole('button', {
            name: 'Save avatar',
        }).click();

        await expect(picker(page)).toHaveCount(0);
        await expect(profileImage(page)).toHaveAttribute('src', /blue_dog_1/);

        const stored = await db.collection('users').findOne({
            _id: new ObjectId(user.id),
        });

        expect(stored.avatarId).toBe('blue');

        await page.reload();
        await expect(profileImage(page)).toHaveAttribute('src', /blue_dog_1/);

        await page.evaluate(() => localStorage.removeItem('watchdog_token'));
        await page.goto('/login');

        const login = await request.post(`${api}/auth/login`, {
            data: { email: user.email, password },
        });

        expect(login.ok()).toBeTruthy();

        const { data } = await login.json();
        expect(data.user.avatarId).toBe('blue');

        await signIn(page, { token: data.token });
        await page.goto('/profile');

        await expect(profileImage(page)).toHaveAttribute('src', /blue_dog_1/);

        await page.goto('/subscriptions');

        await expect(page.getByRole('heading', {
            name: 'All subscriptions',
        })).toBeVisible();

        const accountMenu = page.locator('.dashboard-avatar');

        await expect(accountMenu)
            .toHaveText(Array.from(user.name.trim())[0].toUpperCase());

        await accountMenu.click();

        await expect(page.locator('.dashboard-account-initial img'))
            .toHaveAttribute('src', /blue_dog_1/);

        await expect(page.locator('.dashboard-account-initial img'))
            .toBeVisible();

        await page.goto('/products');
        await expect(page.locator('.wd-products-hero img'))
            .toHaveAttribute('src', /blue_dog_1/);

        await page.goto('/notifications');
        await expect(page.locator('.wd-notifications-hero img'))
            .toHaveAttribute('src', /blue_dog_1/);
    });

    test('Hebrew avatar picker saves the avatar without changing account language', async ({ page, request }) => {
        const user = await createUser(request);
        await signIn(page, user);
        await page.goto('/profile');

        const switcher = page.locator('.wd-language-switcher button');
        await chooseOption(switcher, 'he');
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await page.getByRole('button', { name: 'החלפת אווטאר', exact: true }).click();
        await expect(picker(page).getByRole('button', { name: 'הכלב הכחול' })).toBeVisible();
        await picker(page).getByRole('button', { name: 'הכלב הכחול' }).click();
        await picker(page).getByRole('button', { name: 'שמירת אווטאר' }).click();
        await expect(picker(page)).toHaveCount(0);
        await expect(profileImage(page)).toHaveAttribute('src', /blue_dog_1/);

        const hebrewProfile = await profile(request, user);
        expect(hebrewProfile.avatarId).toBe('blue');
        expect(hebrewProfile.preferredLanguage).toBe('he');
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(profileImage(page)).toHaveAttribute('src', /blue_dog_1/);
        await chooseOption(switcher, 'en');
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
        const englishProfile = await profile(request, user);
        expect(englishProfile.avatarId).toBe('blue');
        expect(englishProfile.preferredLanguage).toBe('en');
    });

    test('New avatar pack is localized and persists every new avatar', async ({ page, request }) => {
        const user = await createUser(request);
        await signIn(page, user);
        await page.goto('/profile');
        const switcher = page.locator('.wd-language-switcher button');
        const avatars = [
            { id: 'corgi', en: 'The Corgi', he: 'הקורגי', image: /corgi-pink-bow/ },
            { id: 'shepherd', en: 'The Guardian', he: 'השומר', image: /german-shepherd/ },
            { id: 'poodle', en: 'The Scholar', he: 'המלומד', image: /poodle-dog/ },
        ];
        await showPicker(page);
        await expect(picker(page).locator('.avatar-option')).toHaveCount(6);
        for (const avatar of avatars) {
            await expect(picker(page).getByRole('button', { name: avatar.en, exact: true })).toBeVisible();
        }
        await picker(page).getByRole('button', { name: 'Cancel', exact: true }).click();
        await chooseOption(switcher, 'he');
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        for (const avatar of avatars) {
            await page.getByRole('button', { name: 'החלפת אווטאר', exact: true }).click();
            const option = picker(page).getByRole('button', { name: avatar.he, exact: true });
            await expect(option).toBeVisible();
            await option.click();
            await picker(page).getByRole('button', { name: 'שמירת אווטאר', exact: true }).click();
            await expect(picker(page)).toHaveCount(0);
            await expect(profileImage(page)).toHaveAttribute('src', avatar.image);
            await expect(profileImage(page)).toHaveAttribute('alt', avatar.he);
            const saved = await profile(request, user);
            expect(saved.avatarId).toBe(avatar.id);
            expect(saved.preferredLanguage).toBe('he');
        }
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(profileImage(page)).toHaveAttribute('src', /poodle-dog/);
        await chooseOption(switcher, 'en');
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
        await expect(profileImage(page)).toHaveAttribute('alt', 'The Scholar');
        const saved = await profile(request, user);
        expect(saved.avatarId).toBe('poodle');
        expect(saved.preferredLanguage).toBe('en');
    });

    test('Avatar defaults and account isolation are enforced by the API', async ({ request }) => {
        const first = await createUser(request);
        const second = await createUser(request);

        expect((await profile(request, first)).avatarId).toBe('original');
        expect((await profile(request, second)).avatarId).toBe('original');

        await db.collection('users').updateOne(
            { _id: new ObjectId(first.id) },
            { $unset: { avatarId: '' } }
        );

        expect((await profile(request, first)).avatarId).toBe('original');

        const updated = await request.patch(`${api}/users/me`, {
            headers: headers(first),
            data: { avatarId: 'scarf' },
        });

        expect(updated.ok()).toBeTruthy();
        expect((await profile(request, first)).avatarId).toBe('scarf');
        expect((await profile(request, second)).avatarId).toBe('original');

        const invalid = await request.patch(`${api}/users/me`, {
            headers: headers(first),
            data: { avatarId: 'invalid' },
        });

        expect(invalid.status()).toBe(400);
        expect((await profile(request, first)).avatarId).toBe('scarf');

        const unauthorized = await request.patch(`${api}/users/me`, {
            data: { avatarId: 'blue' },
        });

        expect(unauthorized.status()).toBe(401);
    });

    test('Avatar cancel and failed save do not change the active selection', async ({ page, request }) => {
        const user = await createUser(request);

        await signIn(page, user);
        await page.goto('/profile');

        await showPicker(page);

        await picker(page).getByRole('button', {
            name: 'The Explorer',
            exact: true,
        }).click();

        await picker(page).getByRole('button', {
            name: 'Cancel',
        }).click();

        await expect(profileImage(page)).toHaveAttribute('src', /green-cap-dog/);
        expect((await profile(request, user)).avatarId).toBe('original');

        await showPicker(page);

        await page.route('**/api/v1/users/me', async route => {
            if (route.request().method() !== 'PATCH') {
                return route.continue();
            }

            await route.fulfill({
                status: 500,
                json: {
                    success: false,
                    error: {
                        message: 'Avatar save unavailable',
                    },
                },
            });
        });

        await picker(page).getByRole('button', {
            name: 'The Explorer',
            exact: true,
        }).click();

        await picker(page).getByRole('button', {
            name: 'Save avatar',
        }).click();

        await expect(picker(page).getByRole('alert')).toBeVisible();
        await expect(picker(page)).toBeVisible();

        expect((await profile(request, user)).avatarId).toBe('original');

        await page.unroute('**/api/v1/users/me');

        await picker(page).getByRole('button', {
            name: 'Save avatar',
        }).click();

        await expect(picker(page)).toHaveCount(0);
        await expect(profileImage(page)).toHaveAttribute('src', /scarf_dog_2/);
    });

    test('Avatar picker remains usable on desktop and mobile', async ({ page, request }) => {
        await signIn(page, await createUser(request));
        await page.goto('/profile');

        await showPicker(page);

        for (const width of [1440, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 844 });

            const modal = page.locator('.modal').filter({
                has: picker(page),
            });

            await expect(modal).toBeVisible();

            const bounds = await modal.boundingBox();

            expect(bounds.x).toBeGreaterThanOrEqual(-1);
            expect(bounds.y).toBeGreaterThanOrEqual(-1);
            expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
            expect(bounds.y + bounds.height).toBeLessThanOrEqual(845);

            const actions = picker(page).locator('.form-dialog-actions');

            await expect(actions).toHaveCSS(
                'justify-content',
                /^(flex-start|flow-start|start)$/
            );

            const group = await actions.boundingBox();
            const cancel = await actions.getByRole('button', {
                name: 'Cancel',
            }).boundingBox();

            const save = await actions.getByRole('button', {
                name: 'Save avatar',
            }).boundingBox();

            expect(Math.abs(Math.min(cancel.x, save.x) - group.x))
                .toBeLessThanOrEqual(2);

            for (const button of [cancel, save]) {
                expect(button.x).toBeGreaterThanOrEqual(group.x - 1);
                expect(button.x + button.width)
                    .toBeLessThanOrEqual(group.x + group.width + 1);
                expect(button.height).toBeGreaterThanOrEqual(24);
                expect(button.height).toBeLessThanOrEqual(56);
            }

            await expect.poll(() => page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth
            )).toBeLessThanOrEqual(1);
        }

        await picker(page).getByRole('button', {
            name: 'The Blue Dog',
            exact: true,
        }).click();

        await expect(picker(page).getByRole('button', {
            name: 'Save avatar',
        })).toBeEnabled();
    });
});

test('Shared page presentation remains consistent', async ({ page, request }) => {
    test.setTimeout(90000);

    await signIn(page, await createUser(request));

    for (const width of [1440, 768, 390, 320]) {
        await page.setViewportSize({ width, height: 844 });

        let referenceHeader;
        let referenceTypography;
        let referenceButton;
        let referenceTab;

        for (const route of ['/subscriptions', '/products', '/notifications']) {
            await page.goto(route);

            const header = page.locator('.page-header--illustrated');
            const mascot = header.locator('.page-header-illustration');

            await expect(header).toBeVisible();
            await expect(mascot).toBeVisible();

            await expect.poll(() =>
                mascot.evaluate(img => img.naturalWidth)
            ).toBeGreaterThan(0);

            const typography = await header.locator('.page-header-title').evaluate(element => {
                const css = getComputedStyle(element);

                return {
                    fontSize: css.fontSize,
                    fontWeight: css.fontWeight,
                    fontFamily: css.fontFamily,
                    lineHeight: css.lineHeight,
                    letterSpacing: css.letterSpacing
                };
            });

            console.log(route, width, typography);

            if (!referenceTypography) {
                referenceTypography = typography;
            } else {
                expect.soft(typography, route + ' at ' + width + 'px')
                    .toEqual(referenceTypography);
            }

            const geometry = await header.evaluate(element => {
                const img = element.querySelector('.page-header-illustration');
                const title = element.querySelector('.page-header-title');

                const i = img.getBoundingClientRect();
                const t = title.getBoundingClientRect();
                const h = element.getBoundingClientRect();

                return {
                    imageX: i.x,
                    imageY: i.y,
                    imageWidth: i.width,
                    imageHeight: i.height,
                    titleX: t.x,
                    titleY: t.y,
                    headerWidth: h.width,
                };
            });

            if (!referenceHeader) {
                referenceHeader = geometry;
            } else {
                for (const key of Object.keys(geometry)) {
                    expect.soft(
                        Math.abs(geometry[key] - referenceHeader[key]),
                        `${route} at ${width}px: ${key}`
                    ).toBeLessThanOrEqual(1.5);
                }
            }

            if (route !== '/notifications') {
                const action = page.locator('.wd-page-empty-action');

                await expect(action).toBeVisible();

                const styles = await action.evaluate(button => {
                    const css = getComputedStyle(button);

                    return {
                        background: css.backgroundColor,
                        radius: css.borderRadius,
                        font: css.fontFamily,
                        fontSize: css.fontSize,
                        fontWeight: css.fontWeight,
                        padding: css.padding,
                        height: button.getBoundingClientRect().height,
                    };
                });

                if (!referenceButton) {
                    referenceButton = styles;
                } else {
                    expect.soft(styles).toEqual(referenceButton);
                }

                const tab = page.locator(
                    '.dashboard-all-filter, .wd-product-tabs button'
                ).first();

                await expect(tab).toBeVisible();

                const tabStyles = await tab.evaluate(button => {
                    const css = getComputedStyle(button);

                    return {
                        background: css.backgroundColor,
                        radius: css.borderRadius,
                        fontSize: css.fontSize,
                        fontWeight: css.fontWeight,
                        borderBottom: css.borderBottomStyle,
                        borderColor: css.borderBottomColor,
                    };
                });

                if (route === '/subscriptions') {
                    referenceTab = tabStyles;

                    expect.soft(tabStyles).toMatchObject({
                        radius: '999px',
                        fontSize: '12px',
                        fontWeight: '600',
                        borderBottom: 'solid',
                        borderColor: 'rgba(0, 0, 0, 0)',
                    });

                    expect.soft(tabStyles.background)
                        .not.toBe('rgba(0, 0, 0, 0)');

                    await expect(
                        page.locator('.dashboard-filter-group [role="combobox"]')
                    ).toHaveCount(3);
                } else {
                    expect.soft(tabStyles).toEqual({
                        background: 'rgba(0, 0, 0, 0)',
                        radius: '0px',
                        fontSize: '14px',
                        fontWeight: '500',
                        borderBottom: 'solid',
                        borderColor: referenceTab.background,
                    });
                }
            }

            await expect.poll(() => page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth
            )).toBeLessThanOrEqual(1);
        }
    }
});
