import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const password = 'WatchDogTest123!';

async function register(page) {
    const email = `logout-${randomUUID()}@example.com`;

    await page.goto('/register');
    await page.locator('#register-name').fill('Logout Test User');
    await page.locator('#register-email').fill(email);
    await page.locator('#register-password').fill(password);
    await page.locator('#register-confirm-password').fill(password);

    await page.getByRole('button', {
        name: 'Register',
        exact: true
    }).click();

    await expect(page).toHaveURL(/\/subscriptions$/);

    return email;
}

async function login(page, email, expectedPath) {
    await expect(page).toHaveURL(/\/login$/);

    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);

    await page.getByRole('button', {
        name: 'Sign In',
        exact: true
    }).click();

    await expect(page).toHaveURL(
        new RegExp(`${expectedPath}$`)
    );
}

async function headerLogout(page) {
    await page.getByLabel('Account menu').click();

    await page.getByRole('button', {
        name: 'Logout',
        exact: true
    }).click();

    await expect(page).toHaveURL(/\/login$/);

    await expect.poll(() =>
        page.evaluate(() => localStorage.getItem('watchdog_token'))
    ).toBeNull();
}

for (const path of ['/products', '/notifications']) {
    test(`Header logout from ${path} returns to subscriptions after login`, async ({ page }) => {
        const email = await register(page);

        await page.goto(path);
        await headerLogout(page);
        await login(page, email, '/subscriptions');
    });
}

test('Profile logout returns to subscriptions after login', async ({ page }) => {
    const email = await register(page);

    await page.goto('/profile');
    await page.locator('.profile-logout').click();

    await login(page, email, '/subscriptions');
});

test('Protected deep link still restores the requested page', async ({ page }) => {
    const email = await register(page);

    await headerLogout(page);
    await page.goto('/notifications');

    await login(page, email, '/notifications');
});

test('Invalid session preserves the requested protected page', async ({ page }) => {
    const email = await register(page);

    await page.evaluate(() => {
        localStorage.setItem('watchdog_token', 'invalid-test-token');
    });

    await page.goto('/products');

    await login(page, email, '/products');
});
