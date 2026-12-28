import { test, expect } from '@playwright/test';
import { chooseOption } from './helpers/dropdown.js';

test('language switch updates direction, labels and survives navigation and reload', async ({ page }) => {
    await page.goto('/login');
    const switcher = page.locator('.wd-language-switcher button');
    await chooseOption(switcher, 'he');

    await expect(page.locator('html')).toHaveAttribute('lang', 'he');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.getByRole('heading', { name: 'ברוכים השבים' })).toBeVisible();
    await expect(page.getByLabel('דוא״ל', { exact: true })).toBeVisible();

    await page.getByRole('link', { name: 'שכחת סיסמה?' }).click();
    await expect(page.getByRole('heading', { name: 'שכחת סיסמה' })).toBeVisible();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(switcher).toHaveAttribute('value', 'he');

    await chooseOption(switcher, 'en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByRole('heading', { name: 'Forgot Password' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Back to Sign In' })).toBeVisible();
});
