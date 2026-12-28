import { test, expect } from '@playwright/test';
import { chooseOption } from './helpers/dropdown.js';
import { randomUUID } from 'node:crypto';

const PASSWORD = 'WatchDogTest123!';

const identity = (overrides = {}) => {
    const id = randomUUID();

    return {
        sub: `google-${id}`,
        email: `${id}@gmail.com`,
        email_verified: true,
        name: 'Google Test User',
        ...overrides,
    };
};

const credentialFor = (payload) =>
    'watchdog-e2e:' +
    Buffer.from(JSON.stringify(payload)).toString('base64url');

async function installGoogle(page, payload, options = {}) {
    const credential = options.invalid
        ? 'invalid-google-token'
        : credentialFor(payload);

    const script = `
        (() => {
            let config;

            window.google = {
                accounts: {
                    id: {
                        initialize(value) {
                            config = value;
                        },

                        renderButton(container, settings) {
                            const button = document.createElement('button');

                            button.type = 'button';
                            button.textContent =
                                settings.locale === 'en'
                                    ? 'Continue with Google'
                                    : settings.locale === 'he'
                                        ? 'המשך עם Google'
                                        : 'Google locale not configured';

                            button.style.width = '100%';
                            button.style.minHeight = '40px';

                            button.addEventListener('click', () => {
                                const response = {
                                    credential: ${JSON.stringify(credential)},
                                    select_by: 'btn',
                                };

                                config.callback(response);

                                if (${Boolean(options.duplicate)}) {
                                    config.callback(response);
                                }
                            });

                            container.replaceChildren(button);
                        },

                        cancel() {},
                        prompt() {},
                        disableAutoSelect() {},
                    },
                },
            };
        })();
    `;

    await page.route(
        'https://accounts.google.com/gsi/client*',
        route => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: script,
        })
    );
}

const googleButton = (page) =>
    page.getByRole('button', {
        name: 'Continue with Google',
        exact: true,
    });

async function signIn(page, route = '/login') {
    await page.goto(route);
    await googleButton(page).click();

    await expect(page).toHaveURL(/\/subscriptions$/);
}

async function openProfile(page) {
    await page.goto('/profile');

    await expect(
        page.getByRole('heading', {
            name: 'Profile',
            exact: true,
        })
    ).toBeVisible();
}

async function logout(page) {
    await openProfile(page);

    await page.getByRole('button', {
        name: 'Log out',
        exact: true,
    }).click();

    await expect(page).toHaveURL(/\/login$/);
}

const isGoogleResponse = response =>
    new URL(response.url()).pathname.endsWith('/auth/google') &&
    response.request().method() === 'POST';

test.describe('Google Authentication UI', () => {
    test('01 - English Google button on Login', async ({ page }) => {
        await installGoogle(page, identity());
        await page.goto('/login');

        await expect(googleButton(page)).toBeVisible();
        await expect(googleButton(page)).toBeEnabled();
    });

    test('Google registration and returning login respect the persisted account language', async ({ page }) => {
        const payload = identity();
        await installGoogle(page, payload);
        await page.goto('/register');

        let language = page.locator('.wd-language-switcher button');
        const hebrewButton = page.getByRole('button', { name: 'המשך עם Google', exact: true });
        await chooseOption(language, 'he');
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await expect(hebrewButton).toBeVisible();
        await expect(page.getByText('או המשך באמצעות דוא״ל', { exact: true })).toBeVisible();

        const firstResponse = page.waitForResponse(isGoogleResponse);
        await hebrewButton.click();
        const first = await firstResponse;
        expect(first.ok()).toBeTruthy();
        const firstBody = await first.json();
        expect(firstBody.data.user.preferredLanguage).toBe('he');
        expect(firstBody.data.user.authProvider).toBe('google');
        await expect(page).toHaveURL(/\/subscriptions$/);
        await expect(page.locator('html')).toHaveAttribute('lang', 'he');

        await page.goto('/profile');
        await expect(page.getByRole('heading', { name: 'פרופיל', exact: true })).toBeVisible();
        await expect(page.getByText('הסיסמה שלך מנוהלת בחשבון Google שלך.')).toBeVisible();
        await page.locator('.profile-logout').click();
        await expect(page).toHaveURL(/\/login$/);

        page = await page.context().newPage();
        await installGoogle(page, payload);
        await page.goto('/login');
        language = page.locator('.wd-language-switcher button');
        // The signed-out UI can change without overwriting the account preference.
        await chooseOption(language, 'en');
        await expect(googleButton(page)).toBeVisible();
        const nextResponse = page.waitForResponse(isGoogleResponse);
        await googleButton(page).click();
        const next = await nextResponse;
        expect(next.ok()).toBeTruthy();
        const nextBody = await next.json();
        expect(nextBody.data.user._id).toBe(firstBody.data.user._id);
        expect(nextBody.data.user.preferredLanguage).toBe('he');
        await expect(page).toHaveURL(/\/subscriptions$/);
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

        const updated = page.waitForResponse(response =>
            new URL(response.url()).pathname.endsWith('/users/me') &&
            response.request().method() === 'PATCH'
        );
        await chooseOption(language, 'en');
        expect((await updated).ok()).toBeTruthy();
        await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
        await page.reload();
        await expect(page.locator('html')).toHaveAttribute('lang', 'en');
        await expect(language).toHaveAttribute('value', 'en');
    });

    test('Google credential failures are visible in Hebrew', async ({ page }) => {
        await installGoogle(page, identity(), { invalid: true });
        await page.goto('/login');
        await chooseOption(page.locator('.wd-language-switcher button'), 'he');
        await page.getByRole('button', { name: 'המשך עם Google', exact: true }).click();
        await expect(page.getByText('ההתחברות באמצעות Google נכשלה. יש לנסות שוב.')).toBeVisible();
        await expect(page).toHaveURL(/\/login$/);
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    });

    test('02 - English Google button on Register', async ({ page }) => {
        await installGoogle(page, identity());
        await page.goto('/register');

        await expect(googleButton(page)).toBeVisible();
        await expect(googleButton(page)).toBeEnabled();
    });

    test('03 - Google registration from Register page', async ({ page }) => {
        const user = identity();
        await installGoogle(page, user);

        await signIn(page, '/register');
        await openProfile(page);

        await expect(page.locator('#profile-email'))
            .toHaveValue(user.email);

        await expect(page.locator('#profile-name'))
            .toHaveValue(user.name);
    });

    test('04 - First Google login creates an account', async ({ page }) => {
        const user = identity();
        await installGoogle(page, user);

        await signIn(page);
        await openProfile(page);

        await expect(page.locator('#profile-email'))
            .toHaveValue(user.email);
    });

    test('05 - Repeated login returns the same account', async ({ page, browser }) => {
        const googleIdentity = identity();

        await installGoogle(page, googleIdentity);
        await page.goto('/login');

        const firstResponse = page.waitForResponse(isGoogleResponse);
        await googleButton(page).click();

        const firstHttp = await firstResponse;
        expect(firstHttp.status()).toBe(200);

        const first = await firstHttp.json();

        await expect(page).toHaveURL(/\/subscriptions$/);
        await logout(page);

        expect(await page.evaluate(() =>
            localStorage.getItem('watchdog_token')
        )).toBeNull();

        const secondContext = await browser.newContext({
            baseURL: 'http://localhost:5175',
            locale: 'en-US'
        });

        try {
            const secondPage = await secondContext.newPage();

            await installGoogle(secondPage, googleIdentity);
            await secondPage.goto('/login');

            const secondResponse =
                secondPage.waitForResponse(isGoogleResponse);

            await googleButton(secondPage).click();

            const secondHttp = await secondResponse;
            expect(secondHttp.status()).toBe(200);

            const second = await secondHttp.json();

            expect(second.data.user._id)
                .toBe(first.data.user._id);

            await expect(secondPage).toHaveURL(/\/subscriptions$/);
        } finally {
            await secondContext.close();
        }
    });
    test('15 - Google login preserves protected profile redirect', async ({ page }) => {
        await installGoogle(page, identity());

        await page.goto('/profile');
        await expect(page).toHaveURL(/\/login$/);

        await googleButton(page).click();

        await expect(page).toHaveURL(/\/profile$/);
        await expect(page.locator('#profile-email')).toBeVisible();
    });

    test('16 - Google login preserves protected products redirect', async ({ page }) => {
        await installGoogle(page, identity());

        await page.goto('/products');
        await expect(page).toHaveURL(/\/login$/);

        await googleButton(page).click();

        await expect(page).toHaveURL(/\/products$/);
    });
    test('17 - Google header logout returns to subscriptions after login', async ({ page }) => {
        await installGoogle(page, identity());
        await signIn(page);

        await page.goto('/notifications');
        await page.getByLabel('Account menu').click();
        await page.getByRole('button', {
            name: 'Logout',
            exact: true,
        }).click();

        await expect(page).toHaveURL(/\/login$/);

        await expect.poll(() =>
            page.evaluate(() => localStorage.getItem('watchdog_token'))
        ).toBeNull();

        await googleButton(page).click();
        await expect(page).toHaveURL(/\/subscriptions$/);
    });

    test('18 - Google profile logout returns to subscriptions after login', async ({ page }) => {
        await installGoogle(page, identity());
        await signIn(page);
        await logout(page);

        await googleButton(page).click();
        await expect(page).toHaveURL(/\/subscriptions$/);
    });

    test('06 - Session survives page refresh', async ({ page }) => {
        await installGoogle(page, identity());

        await signIn(page);
        await page.reload();

        await expect(page).toHaveURL(/\/subscriptions$/);

        await openProfile(page);

        await expect(
            page.getByText('Account security', { exact: true })
        ).toBeVisible();
    });

    test('07 - Logout protects private pages', async ({ page }) => {
        await installGoogle(page, identity());

        await signIn(page);
        await logout(page);

        await page.goto('/subscriptions');

        await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    });

    test('08 - Invalid Google credential shows an error', async ({ page }) => {
        await installGoogle(page, identity(), {
            invalid: true,
        });

        await page.goto('/login');
        await googleButton(page).click();

        await expect(page.getByText(
            'Google authentication failed. Please try again.',
            { exact: true }
        )).toBeVisible();

        await expect(page).toHaveURL(/\/login$/);

        await page.goto('/subscriptions');
        await expect(page).toHaveURL(/\/login(?:\?.*)?$/);
    });

    test('09 - Existing local email cannot be claimed through Google', async ({ page, request }) => {
        const user = identity();

        const registered = await request.post(
            'http://localhost:5003/api/v1/auth/register',
            {
                data: {
                    name: 'Local Account',
                    email: user.email,
                    password: PASSWORD,
                },
            }
        );

        expect(registered.status()).toBe(201);

        await installGoogle(page, user);
        await page.goto('/login');

        const responsePromise =
            page.waitForResponse(isGoogleResponse);

        await googleButton(page).click();

        const response = await responsePromise;

        expect(response.status()).toBe(409);

        await expect(page.getByText(
            /This email is already registered/
        )).toBeVisible();

        await expect(page).toHaveURL(/\/login$/);
    });

    test('10 - Duplicate Google callbacks send one request', async ({ page }) => {
        await installGoogle(page, identity(), {
            duplicate: true,
        });

        let requests = 0;

        page.on('request', request => {
            if (
                request.method() === 'POST' &&
                new URL(request.url()).pathname.endsWith('/auth/google')
            ) {
                requests++;
            }
        });

        await signIn(page);
        await openProfile(page);

        expect(requests).toBe(1);
    });

    test('11 - Google profile hides password and email changes', async ({ page }) => {
        await installGoogle(page, identity());

        await signIn(page);
        await openProfile(page);

        await expect(page.locator('#profile-email'))
            .toHaveAttribute('readonly', '');

        await expect(page.getByRole('button', {
            name: 'Change password',
            exact: true,
        })).toHaveCount(0);

        await expect(page.getByRole('button', {
            name: 'Change email address',
            exact: true,
        })).toHaveCount(0);

        await expect(page.getByText(
            'Your password is managed by your Google account.'
        )).toBeVisible();
    });

    test('12 - Google profile updates persist', async ({ page }) => {
        await installGoogle(page, identity());

        await signIn(page);
        await openProfile(page);

        await page.locator('#profile-name')
            .fill('Updated Google User');

        const toggle = page.locator(
            '.profile-notification-setting button, ' +
            '.profile-notification-setting input[type="checkbox"]'
        );

        await expect(toggle).toHaveCount(1);

        await toggle.click();

        const saved = page.waitForResponse(response =>
            new URL(response.url()).pathname.endsWith('/users/me') &&
            response.request().method() === 'PATCH'
        );

        await page.getByRole('button', {
            name: 'Save changes',
            exact: true,
        }).click();

        const response = await saved;

        expect(response.status()).toBe(200);

        const body = await response.json();
        const updated = body.data.user ?? body.data;

        expect(updated.emailNotificationsEnabled).toBe(false);

        await page.reload();

        await expect(page.locator('#profile-name'))
            .toHaveValue('Updated Google User');

        await expect(page.getByText(
            'Account security', { exact: true }
        )).toBeVisible();

        const persisted = await toggle.evaluate(element =>
            element.getAttribute('aria-checked') ??
            String(element.checked)
        );

        expect(persisted).toBe('false');
    });

    test('13 - Local password login still works with Google enabled', async ({ page, request }) => {
        const user = identity();

        const registered = await request.post(
            'http://localhost:5003/api/v1/auth/register',
            {
                data: {
                    name: 'Local User',
                    email: user.email,
                    password: PASSWORD,
                },
            }
        );

        expect(registered.status()).toBe(201);

        await installGoogle(page, identity());
        await page.goto('/login');

        await page.locator('#login-email').fill(user.email);
        await page.locator('#login-password').fill(PASSWORD);

        await page.getByRole('button', {
            name: 'Sign In',
            exact: true,
        }).click();

        await expect(page).toHaveURL(/\/subscriptions$/);

        await openProfile(page);

        await expect(page.getByRole('button', {
            name: 'Change password',
            exact: true,
        })).toBeVisible();

        await expect(page.getByRole('button', {
            name: 'Change email address',
            exact: true,
        })).toBeVisible();
    });

    test('14 - Google authentication works on mobile', async ({ page }) => {
        await page.setViewportSize({
            width: 390,
            height: 844,
        });

        await installGoogle(page, identity());

        for (const route of ['/login', '/register']) {
            await page.goto(route);

            await expect(googleButton(page)).toBeVisible();

            await expect.poll(() =>
                page.evaluate(() =>
                    document.documentElement.scrollWidth <=
                    window.innerWidth + 1
                )
            ).toBe(true);
        }

        await googleButton(page).click();

        await expect(page).toHaveURL(/\/subscriptions$/);
    });
});
