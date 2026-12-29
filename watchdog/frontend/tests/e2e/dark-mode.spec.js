import { test, expect } from '@playwright/test';
import { chooseOption } from './helpers/dropdown.js';

test('dark mode is off by default, and the choice survives navigation and reload', async ({ page }) => {
    await page.goto('/login');
    const html = page.locator('html');
    const colorScheme = () => page.evaluate(() => getComputedStyle(document.documentElement).colorScheme);

    await expect(html).not.toHaveAttribute('data-theme', 'dark');
    expect(await colorScheme()).toBe('light');

    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await expect(html).toHaveAttribute('data-theme', 'dark');
    expect(await colorScheme()).toBe('dark');

    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await expect(page.getByRole('heading', { name: 'Forgot Password' })).toBeVisible();
    await page.reload();
    await expect(html).toHaveAttribute('data-theme', 'dark');

    await chooseOption(page.locator('.wd-language-switcher button'), 'he');
    await page.getByRole('button', { name: 'מעבר למצב בהיר' }).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
    await page.reload();
    await expect(html).not.toHaveAttribute('data-theme', 'dark');
});
