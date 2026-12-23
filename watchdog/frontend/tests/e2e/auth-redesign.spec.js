import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const PASSWORD = 'WatchDogTest123!';

const uniqueEmail = () =>
    `auth-${randomUUID()}@example.com`;

async function fillRegister(page, overrides = {}) {
    const data = {
        name: 'WatchDog Test User',
        email: uniqueEmail(),
        password: PASSWORD,
        confirmPassword: PASSWORD,
        ...overrides
    };

    await page.locator('#register-name').fill(data.name);
    await page.locator('#register-email').fill(data.email);
    await page.locator('#register-password').fill(data.password);
    await page.locator('#register-confirm-password')
        .fill(data.confirmPassword);

    return data;
}

async function fillLogin(page, email, password) {
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
}

async function expectMascotLoaded(page) {
    const image = page.locator('.wd-auth-mascot img');

    await expect(image).toBeVisible();

    await expect.poll(() =>
        image.evaluate(img =>
            img.complete && img.naturalWidth > 0
        )
    ).toBe(true);
}

async function expectNoHorizontalOverflow(page) {
    await expect.poll(() =>
        page.evaluate(() =>
            document.documentElement.scrollWidth <=
            window.innerWidth + 1
        )
    ).toBe(true);
}

test.describe('Auth redesign - UI and navigation', () => {

    test('01 - Login layout and form are visible', async ({ page }) => {
        await page.goto('/login');

        await expect(page.getByRole('heading', {
            name: 'Welcome back'
        })).toBeVisible();

        await expect(page.locator('.wd-auth-brand'))
            .toHaveText('WatchDog');

        await expect(page.locator('.wd-auth-intro'))
            .toBeVisible();

        await expect(page.locator('#login-email'))
            .toBeVisible();

        await expect(page.locator('#login-password'))
            .toHaveAttribute('type', 'password');

        await expect(page.getByRole('button', {
            name: 'Sign In', exact: true
        })).toBeEnabled();

        await expectMascotLoaded(page);
    });

    test('02 - Register layout and all fields are visible', async ({ page }) => {
        await page.goto('/register');

        await expect(page.getByRole('heading', {
            name: 'Create your account'
        })).toBeVisible();

        for (const id of [
            'register-name',
            'register-email',
            'register-password',
            'register-confirm-password'
        ]) {
            await expect(page.locator(`#${id}`))
                .toBeVisible();
        }

        await expect(page.locator('#register-password'))
            .toHaveAttribute('type', 'password');

        await expect(page.locator('#register-confirm-password'))
            .toHaveAttribute('type', 'password');

        await expectMascotLoaded(page);
    });

    test('03 - Navigate between Login and Register', async ({ page }) => {
        await page.goto('/login');

        await page.getByRole('link', {
            name: 'Register', exact: true
        }).click();

        await expect(page).toHaveURL(/\/register$/);

        await page.getByRole('link', {
            name: 'Sign In', exact: true
        }).click();

        await expect(page).toHaveURL(/\/login$/);
    });

    test('04 - Forgot password navigation', async ({ page }) => {
        await page.goto('/login');

        await page.getByRole('link', {
            name: 'Forgot password?'
        }).click();

        await expect(page).toHaveURL(/\/forgot-password$/);
    });

    test('05 - Google button is visible but disabled', async ({ page }) => {
        for (const route of ['/login', '/register']) {
            await page.goto(route);

            const googleButton = page.getByRole('button', {
                name: 'Continue with Google'
            });

            await expect(googleButton).toBeVisible();
            await expect(googleButton).toBeDisabled();
        }
    });

    test('06 - Desktop layout has no horizontal overflow', async ({ page }) => {
        await page.setViewportSize({
            width: 1440,
            height: 900
        });

        for (const route of ['/login', '/register']) {
            await page.goto(route);

            await expect(page.locator('.wd-auth-card'))
                .toBeVisible();

            await expect(page.locator('.wd-auth-preview'))
                .toBeVisible();

            await expectNoHorizontalOverflow(page);
        }
    });

    test('07 - Mobile layout remains usable', async ({ page }) => {
        await page.setViewportSize({
            width: 390,
            height: 844
        });

        for (const route of ['/login', '/register']) {
            await page.goto(route);

            await expect(page.locator('.wd-auth-card'))
                .toBeVisible();

            await expect(page.locator('.wd-auth-preview'))
                .toBeHidden();

            await expectMascotLoaded(page);
            await expectNoHorizontalOverflow(page);

            const submit = page.locator(
                '.auth-form button[type="submit"]'
            );

            await submit.scrollIntoViewIfNeeded();
            await expect(submit).toBeInViewport();
            await expect(submit).toBeEnabled();
        }
    });

    test('08 - Narrow mobile layout has no overflow', async ({ page }) => {
        await page.setViewportSize({
            width: 320,
            height: 640
        });

        for (const route of ['/login', '/register']) {
            await page.goto(route);
            await expectNoHorizontalOverflow(page);
        }
    });
});

test.describe('Auth redesign - validation', () => {

    test('09 - Empty login is rejected', async ({ page }) => {
        await page.goto('/login');

        await page.getByRole('button', {
            name: 'Sign In', exact: true
        }).click();

        await expect(page.getByText(
            'Please enter a valid email address.',
            { exact: true }
        )).toBeVisible();

        await expect(page).toHaveURL(/\/login$/);
    });

    test('10 - Invalid login email is rejected', async ({ page }) => {
        await page.goto('/login');
        await fillLogin(page, 'invalid-email', PASSWORD);

        await page.getByRole('button', {
            name: 'Sign In', exact: true
        }).click();

        await expect(page.getByText(
            'Please enter a valid email address.',
            { exact: true }
        )).toBeVisible();
    });

    test('11 - Missing login password is rejected', async ({ page }) => {
        await page.goto('/login');
        await fillLogin(page, uniqueEmail(), '');

        await page.getByRole('button', {
            name: 'Sign In', exact: true
        }).click();

        await expect(page.getByText(
            /Password\s*is required\./i
        )).toBeVisible();
    });

    test('12 - Empty registration is rejected', async ({ page }) => {
        await page.goto('/register');

        await page.getByRole('button', {
            name: 'Register', exact: true
        }).click();

        await expect(page.getByText(
            /Full name must contain between/i
        )).toBeVisible();

        await expect(page).toHaveURL(/\/register$/);
    });

    test('13 - Invalid registration email is rejected', async ({ page }) => {
        await page.goto('/register');

        await fillRegister(page, {
            email: 'invalid-email'
        });

        await page.getByRole('button', {
            name: 'Register', exact: true
        }).click();

        await expect(page.getByText(
            'Please enter a valid email address.',
            { exact: true }
        )).toBeVisible();
    });

    test('14 - Mismatched passwords are rejected', async ({ page }) => {
        await page.goto('/register');

        await fillRegister(page, {
            confirmPassword: 'DifferentPassword123!'
        });

        await page.getByRole('button', {
            name: 'Register', exact: true
        }).click();

        await expect(page.getByText(
            /Passwords\s*do not match\./i
        )).toBeVisible();

        await expect(page).toHaveURL(/\/register$/);
    });
});

test.describe('Auth redesign - real backend', () => {

    test('15 - Registration and login work against real MongoDB', async ({
        page,
        browser
    }) => {
        await page.goto('/register');

        const user = await fillRegister(page);

        await page.getByRole('button', {
            name: 'Register', exact: true
        }).click();

        await expect(page).toHaveURL(/\/subscriptions$/);

        // A fresh browser context has no existing session.
        const context = await browser.newContext({
            baseURL: 'http://localhost:5174'
        });

        try {
            const loginPage = await context.newPage();

            await loginPage.goto('/login');

            await fillLogin(
                loginPage,
                user.email,
                user.password
            );

            await loginPage.getByRole('button', {
                name: 'Sign In', exact: true
            }).click();

            await expect(loginPage)
                .toHaveURL(/\/subscriptions$/);

            await loginPage.reload();

            await expect(loginPage)
                .toHaveURL(/\/subscriptions$/);

        } finally {
            await context.close();
        }
    });

    test('16 - Invalid credentials do not authenticate', async ({ page }) => {
        await page.goto('/login');

        await fillLogin(page, uniqueEmail(), PASSWORD);

        const responsePromise = page.waitForResponse(response =>
            /\/login\/?$/.test(new URL(response.url()).pathname) &&
            response.request().method() === 'POST'
        );

        await page.getByRole('button', {
            name: 'Sign In', exact: true
        }).click();

        const response = await responsePromise;

        expect([400, 401, 403, 404])
            .toContain(response.status());

        await expect(page.getByRole('button', {
            name: 'Sign In', exact: true
        })).toBeEnabled();

        await expect(page).toHaveURL(/\/login$/);

        // Verify that a protected page is still inaccessible.
        await page.goto('/subscriptions');

        await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    });
});
