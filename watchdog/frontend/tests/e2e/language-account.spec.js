import { test, expect } from '@playwright/test';
import { chooseOption } from './helpers/dropdown.js';
import { randomUUID } from 'node:crypto';

// Match the existing real-backend E2E suite. Its Playwright config creates
// an isolated temporary MongoDB database and cleans it up afterward.
const API = 'http://localhost:5002/api/v1';
const password = 'WatchDogTest!2026';
const languageSwitcher = page => page.locator('.wd-language-switcher button');

const waitForApi = (page, method, endpoint, language) =>
    page.waitForResponse(response =>
        new URL(response.url()).origin === new URL(API).origin &&
        new URL(response.url()).pathname.endsWith(endpoint) &&
        response.request().method() === method &&
        (!language || response.request().headers()['accept-language'] === language)
    );

async function expectLanguage(page, language) {
    await expect(page.locator('html')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('dir', language === 'he' ? 'rtl' : 'ltr');
    await expect(languageSwitcher(page)).toHaveAttribute('value', language);
}

test('account language persists, notifications reload, and failed changes leave the old language', async ({ page }) => {
    test.setTimeout(60000);
    expect(process.env.WATCHDOG_E2E_RUN_DB || '').toMatch(/^watchdog_e2e_[0-9a-f]{32}$/);
    const email = `locale-${randomUUID()}@example.com`;
    const subscriptionName = 'Locale test subscription';

    // Refuse cross-origin API traffic outside the dedicated E2E server.
    await page.route('**/*', async route => {
        const request = route.request();
        if (['xhr', 'fetch'].includes(request.resourceType()) &&
            new URL(request.url()).origin !== new URL(API).origin) {
            await route.abort();
            return;
        }
        await route.continue();
    });

    await page.goto('/register');
    await chooseOption(languageSwitcher(page), 'he');
    await expectLanguage(page, 'he');
    await page.locator('#register-name').fill('Locale Test');
    await page.locator('#register-email').fill(email);
    await page.locator('#register-password').fill(password);
    await page.locator('#register-confirm-password').fill(password);

    const registerResponse = waitForApi(page, 'POST', '/auth/register', 'he');
    await page.locator('.auth-form button[type="submit"]').click();
    const registration = await registerResponse;
    expect(registration.ok()).toBeTruthy();
    expect(registration.request().postDataJSON().preferredLanguage).toBe('he');
    const { data: { token, user } } = await registration.json();
    expect(user.preferredLanguage).toBe('he');
    await expect(page).toHaveURL(/\/subscriptions/);
    await expectLanguage(page, 'he');

    // Create a real shared invitation in the isolated DB. Disable outbound
    // notification emails for this test account before generating the event.
    const headers = { Authorization: `Bearer ${token}` };
    const disabled = await page.request.patch(`${API}/users/me`, {
        headers, data: { emailNotificationsEnabled: false }
    });
    expect(disabled.ok()).toBeTruthy();
    const ownerResponse = await page.request.post(`${API}/auth/register`, {
        data: { name: 'Locale Owner', email: `owner-${randomUUID()}@example.com`, password }
    });
    expect(ownerResponse.ok()).toBeTruthy();
    const { data: { token: ownerToken } } = await ownerResponse.json();
    const created = await page.request.post(`${API}/subscriptions`, {
        headers: { Authorization: `Bearer ${ownerToken}` },
        data: {
            name: subscriptionName, category: 'Streaming', price: 20, currency: 'ILS',
            frequency: 'monthly', originalBillingDate: new Date().toISOString().slice(0, 10),
            participantEmails: [email]
        }
    });
    expect(created.ok()).toBeTruthy();

    const hebrewResponse = waitForApi(page, 'GET', '/notifications', 'he');
    await page.goto('/notifications');
    expect((await hebrewResponse).ok()).toBeTruthy();
    const card = page.locator('.wd-notification-card').filter({ hasText: subscriptionName });
    await expect(card).toContainText('הזמנה למנוי משותף');

    const patchResponse = waitForApi(page, 'PATCH', '/users/me');
    const englishResponse = waitForApi(page, 'GET', '/notifications', 'en');
    await chooseOption(languageSwitcher(page), 'en');
    const patch = await patchResponse;
    expect(patch.ok()).toBeTruthy();
    expect(patch.request().postDataJSON()).toEqual({ preferredLanguage: 'en' });
    expect((await patch.json()).data.preferredLanguage).toBe('en');
    expect((await englishResponse).ok()).toBeTruthy();
    await expectLanguage(page, 'en');
    await expect(card).toContainText('Shared subscription invitation');
    await expect(card).not.toContainText('הזמנה למנוי משותף');

    // A network failure must leave the UI in the confirmed previous language.
    const pattern = `${API}/users/me`;
    const failPatch = async route => {
        if (route.request().method() === 'PATCH') {
            await route.abort();
            return;
        }
        await route.fallback();
    };
    await page.route(pattern, failPatch);
    await chooseOption(languageSwitcher(page), 'he');
    await expect(page.getByText('Could not save your language preference. Please try again.')).toBeVisible();
    await expectLanguage(page, 'en');
    await expect(languageSwitcher(page)).toBeEnabled();
    await page.unroute(pattern, failPatch);

    const savedHebrew = waitForApi(page, 'PATCH', '/users/me');
    await chooseOption(languageSwitcher(page), 'he');
    expect((await savedHebrew).ok()).toBeTruthy();
    await expectLanguage(page, 'he');
    await expect(card).toContainText('הזמנה למנוי משותף');

    // A stale localStorage value cannot override the saved account choice.
    await page.evaluate(() => localStorage.setItem('watchdog.language', 'en'));
    await page.reload();
    await expectLanguage(page, 'he');

    // Sign out and deliberately choose English for the public login page.
    await page.locator('.dashboard-avatar').click();
    await page.locator('.dashboard-account-menu button').click();
    await expect(page).toHaveURL(/\/login$/);
    await chooseOption(languageSwitcher(page), 'en');
    await expectLanguage(page, 'en');
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    const loginResponse = waitForApi(page, 'POST', '/auth/login', 'en');
    await page.locator('.auth-form button[type="submit"]').click();
    const login = await loginResponse;
    expect(login.ok()).toBeTruthy();
    expect((await login.json()).data.user.preferredLanguage).toBe('he');
    await expect(page).toHaveURL(/\/subscriptions$/);
    await expectLanguage(page, 'he');
});
