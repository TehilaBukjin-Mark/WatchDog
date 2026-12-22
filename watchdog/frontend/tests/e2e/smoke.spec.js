import { test, expect } from '@playwright/test';

test('application starts and protects private routes', async ({ page }) => {
    await page.goto('/subscriptions');

    await expect(page).toHaveURL(/\/login/);

    await expect(
        page.locator('input[type="password"]')
    ).toBeVisible();
});
