import { test, expect } from '@playwright/test';
import { chooseOption } from './helpers/dropdown.js';
import { randomUUID } from 'node:crypto';

const API = 'http://localhost:5002/api/v1';
const LOGIN = `${API}/auth/login`;

async function prepareLogin(page, language) {
    await page.goto('/login');

    await chooseOption(page.locator('.wd-language-switcher button'), language);

    await expect(page.locator('html'))
        .toHaveAttribute('lang', language);

    await page.locator('#login-email')
        .fill(`locale-${randomUUID()}@example.com`);

    await page.locator('#login-password')
        .fill('WatchDogTest!2026');
}

async function submitLogin(page) {
    await page.locator('.auth-form button[type="submit"]').click();
}

async function mockLoginError(page, status, code, message, details = []) {
    await page.route(LOGIN, async route => {
        if (route.request().method() !== 'POST') {
            await route.fallback();
            return;
        }

        await route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify({
                success: false,
                error: { code, message, details }
            })
        });
    });
}

const languages = [
    {
        language: 'he',
        credentials: 'כתובת הדוא״ל או הסיסמה אינן נכונות',
        validation: 'יש להזין כתובת דוא״ל תקינה',
        business: 'לא ניתן להזמין משתתפים למנוי שבוטל',
        network: 'לא ניתן להתחבר לשרת. יש לנסות שוב.',
        server: 'אירעה שגיאה בשרת. יש לנסות שוב.'
    },
    {
        language: 'en',
        credentials: 'Invalid email or password',
        validation: 'Please enter a valid email address',
        business: 'Cannot invite participants to a cancelled subscription',
        network: 'Unable to connect to the server. Please try again.',
        server: 'Something went wrong on the server. Please try again.'
    }
];

for (const data of languages) {
    const { language } = data;

    test.describe(`API error localization - ${language}`, () => {

        test('real backend returns a specific login error in the active language', async ({ page }) => {
            await prepareLogin(page, language);

            const responsePromise = page.waitForResponse(response =>
                response.url() === LOGIN &&
                response.request().method() === 'POST'
            );

            await submitLogin(page);

            const response = await responsePromise;

            expect(response.status()).toBe(401);

            expect(response.request().headers()['accept-language'])
                .toBe(language);

            const body = await response.json();
            const message = body.error.message;

            expect(typeof message).toBe('string');
            expect(message.trim().length).toBeGreaterThan(0);

            if (language === 'he') {
                expect(message).toMatch(/[\u0590-\u05FF]/u);
            } else {
                expect(message).not.toMatch(/[\u0590-\u05FF]/u);
            }

            await expect(page.getByRole('alert'))
                .toContainText(message);

            await expect(page).toHaveURL(/\/login$/);
        });

        test('preserves specific credential error', async ({ page }) => {
            await prepareLogin(page, language);

            await mockLoginError(
                page, 401, 'INVALID_CREDENTIALS', data.credentials
            );

            await submitLogin(page);

            await expect(page.getByRole('alert'))
                .toContainText(data.credentials);
        });

        test('preserves specific validation details', async ({ page }) => {
            await prepareLogin(page, language);

            await mockLoginError(
                page, 400, 'VALIDATION_ERROR', 'Invalid input',
                [{ field: 'email', message: data.validation }]
            );

            await submitLogin(page);

            await expect(page.getByRole('alert'))
                .toContainText(data.validation);
        });

        test('preserves specific business error', async ({ page }) => {
            await prepareLogin(page, language);

            await mockLoginError(
                page, 422, 'BUSINESS_RULE_VIOLATION', data.business
            );

            await submitLogin(page);

            await expect(page.getByRole('alert'))
                .toContainText(data.business);
        });

        test('localizes network failure', async ({ page }) => {
            await prepareLogin(page, language);

            await page.route(LOGIN, route => route.abort('failed'));

            await submitLogin(page);

            await expect(page.getByRole('alert'))
                .toContainText(data.network);
        });

        for (const status of [400, 502]) {
            test(`localizes a non-JSON HTTP ${status} response`, async ({ page }) => {
                await prepareLogin(page, language);
                await page.route(LOGIN, route => route.fulfill({
                    status,
                    contentType: 'text/plain',
                    body: status === 502 ? 'Bad Gateway' : 'Bad Request'
                }));
                await submitLogin(page);
                const expected = status === 502
                    ? data.server
                    : language === 'he'
                        ? 'יש לבדוק את הפרטים שהוזנו ולנסות שוב.'
                        : 'Please check your input and try again.';
                await expect(page.getByRole('alert')).toContainText(expected);
                await expect(page.getByRole('alert')).not.toContainText('Request failed with status code');
            });
        }

        test('localizes internal server error', async ({ page }) => {
            await prepareLogin(page, language);

            await mockLoginError(
                page, 500, 'INTERNAL_SERVER_ERROR',
                'Unexpected internal error'
            );

            await submitLogin(page);

            await expect(page.getByRole('alert'))
                .toContainText(data.server);
        });
    });
}
