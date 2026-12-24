import { expect } from '@playwright/test';

export async function assertResponsiveActions(
    page,
    group,
    { dialog = null, minButtons = 1 } = {}
) {
    const original = page.viewportSize();

    try {
        for (const width of [1440, 768, 390, 320]) {
            await page.setViewportSize({
                width,
                height: width <= 390 ? 844 : 900
            });

            await expect(group).toBeVisible();
            await expect(group).toHaveCSS(
                'justify-content',
                /^(flex-start|flow-start|start)$/
            );

            const layout = await group.evaluate(el => {
                const box = el.getBoundingClientRect();
                const style = getComputedStyle(el);

                return {
                    width: box.width,
                    minHeight: parseFloat(style.getPropertyValue('--wd-dialog-action-height')),
                    fontSize: parseFloat(style.getPropertyValue('--wd-dialog-button-size')),
                    buttons: [...el.querySelectorAll('button')]
                        .filter(button => button.offsetWidth && button.offsetHeight)
                        .map(button => {
                            const rect = button.getBoundingClientRect();
                            const css = getComputedStyle(button);

                            return {
                                left: rect.left - box.left,
                                right: box.right - rect.right,
                                width: rect.width,
                                height: rect.height,
                                fontSize: parseFloat(css.fontSize),
                                grow: parseFloat(css.flexGrow)
                            };
                        })
                };
            });

            expect(layout.buttons.length).toBeGreaterThanOrEqual(minButtons);
            expect(Number.isFinite(layout.minHeight)).toBe(true);
            expect(Number.isFinite(layout.fontSize)).toBe(true);

            expect(Math.min(...layout.buttons.map(b => b.left)))
                .toBeGreaterThanOrEqual(-1);

            expect(Math.min(...layout.buttons.map(b => b.left)))
                .toBeLessThanOrEqual(2);

            for (const button of layout.buttons) {
                expect(button.right).toBeGreaterThanOrEqual(-1);
                expect(button.height).toBeGreaterThanOrEqual(layout.minHeight - 1);
                expect(button.height).toBeLessThanOrEqual(
                    layout.minHeight + (width <= 480 ? 16 : 8)
                );

                expect(Math.abs(button.fontSize - layout.fontSize))
                    .toBeLessThanOrEqual(1);

                expect(button.grow).toBe(0);
            }

            if (layout.buttons.length === 1 && layout.width >= 300) {
                expect(layout.buttons[0].width)
                    .toBeLessThan(layout.width * 0.85);
            }

            if (dialog) {
                await expect.poll(() => dialog.evaluate(el => {
                    const rect = el.getBoundingClientRect();

                    return (
                        rect.left >= -1 &&
                        rect.right <= window.innerWidth + 1 &&
                        rect.top >= -1 &&
                        rect.bottom <= window.innerHeight + 1 &&
                        el.scrollWidth <= el.clientWidth + 1
                    );
                })).toBe(true);
            }

            await expect.poll(() => page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth
            )).toBeLessThanOrEqual(1);
        }
    } finally {
        if (original) await page.setViewportSize(original);
    }
}
