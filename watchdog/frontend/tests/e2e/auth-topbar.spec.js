import { test, expect } from '@playwright/test';

const routes = ['/login', '/register', '/forgot-password', '/reset-password',
    '/verify-email', '/verify-email-change'];

for (const viewport of [{ width: 1440, height: 900 }, { width: 375, height: 812 }]) {
    for (const language of ['en', 'he']) {
        test(`Shared auth header: ${viewport.width}px / ${language}`, async ({ page }) => {
            await page.setViewportSize(viewport);
            await page.addInitScript(lang => {
                localStorage.setItem('watchdog.language', lang);
                localStorage.setItem('watchdog.theme', 'light');
            }, language);
            for (const route of routes) {
                await page.goto(route);
                await expect(page.locator('html')).toHaveAttribute('dir', language === 'he' ? 'rtl' : 'ltr');
                const header = page.locator('main > .wd-auth-topbar');
                const card = page.locator('.wd-auth-card, .auth-recovery-card');
                await expect(header).toBeVisible();
                await expect(card).toBeVisible();
                await expect(page.locator('.wd-theme-toggle')).toHaveCount(1);
                await expect(page.locator('.wd-language-switcher')).toHaveCount(1);
                await expect(header.locator('.wd-theme-toggle')).toBeVisible();
                await expect(header.locator('.wd-language-switcher')).toBeVisible();
                await expect(card.locator('.wd-theme-toggle, .wd-language-switcher')).toHaveCount(0);
                await expect.poll(async () => {
                    const h = await header.boundingBox();
                    const c = await card.boundingBox();
                    return !!h && !!c && h.y + h.height <= c.y + 1;
                }).toBe(true);
                await expect.poll(() => page.evaluate(() =>
                    document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
                await header.locator('.wd-theme-toggle').click();
                await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
                await header.locator('.wd-language-switcher [role="combobox"]').click();
                await expect(page.getByRole('option', { name: language === 'he' ? 'English' : 'עברית' })).toBeVisible();
                await page.getByRole('option', { name: language === 'he' ? 'English' : 'עברית' }).click();
                await expect(page.locator('html')).toHaveAttribute('dir', language === 'he' ? 'ltr' : 'rtl');
            }
        });
    }
}
