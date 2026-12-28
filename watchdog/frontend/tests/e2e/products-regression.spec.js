import { assertResponsiveActions } from './helpers/dialog-layout.js';
import { chooseOption } from './helpers/dropdown.js';
import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const password = 'WatchDogTest!2026';
const apiOrigin = 'http://localhost:5002';
const productsPattern = `${apiOrigin}/**/products`;
const browserErrors = new WeakMap();

// Small but real files: the server checks the content, not only the extension.
const pdfContent = Buffer.from('%PDF-1.7 test document');
const pngContent = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
    'base64'
);

const pdf = (name = 'receipt.pdf', buffer = pdfContent) => ({
    name,
    mimeType: 'application/pdf',
    buffer
});

const png = (name = 'photo.png') => ({
    name,
    mimeType: 'image/png',
    buffer: pngContent
});

// Products use UTC calendar days, in the form and on the server.
function utcDate(offset = 0) {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
}

function shortDate(value) {
    return new Intl.DateTimeFormat('en-US', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC'
    }).format(new Date(value));
}

async function protect(page) {
    const errors = [];
    browserErrors.set(page, errors);

    page.on('pageerror', error => errors.push(error.message));

    await page.route('**/*', async route => {
        const request = route.request();

        if (
            ['xhr', 'fetch'].includes(request.resourceType()) &&
            new URL(request.url()).origin !== apiOrigin
        ) {
            errors.push(`Unexpected API destination: ${request.url()}`);
            await route.abort();
            return;
        }

        await route.continue();
    });
}

async function register(page, name = 'QA Owner') {
    await page.goto('/register');

    await page.locator('#register-name').fill(name);
    await page.locator('#register-email').fill(`qa-${randomUUID()}@example.com`);
    await page.locator('#register-password').fill(password);
    await page.locator('#register-confirm-password').fill(password);
    await page.getByRole('button', { name: 'Register', exact: true }).click();

    await expect(page).toHaveURL(/\/subscriptions/);
}

function card(page, name) {
    return page.locator('.wd-product-card').filter({
        has: page.getByRole('heading', { name, exact: true })
    });
}

function formDialog(page, mode = 'Add') {
    return page.getByRole('dialog', {
        name: `${mode} Product & Warranty`,
        exact: true
    });
}

function submitButton(dialog) {
    return dialog.getByRole('button', { name: 'Create product', exact: true });
}

function fileInput(dialog) {
    return dialog.locator('input[type="file"]');
}

async function openAdd(page) {
    await page.goto('/products?add=1');

    const dialog = formDialog(page);
    await expect(dialog).toBeVisible();

    return dialog;
}

async function submitCreate(page, dialog, name) {
    await submitButton(dialog).click();

    await expect(dialog).toBeHidden();
    await expect(card(page, name)).toHaveCount(1);
}

async function createProduct(page, name, { purchased, ends, store, files } = {}) {
    const dialog = await openAdd(page);

    await dialog.locator('#product-name').fill(name);

    if (purchased) {
        await dialog.locator('#product-purchase-date').fill(purchased);
    }

    if (ends) {
        await dialog.locator('input[value="endDate"]').check();
        await dialog.locator('#product-warranty-end').fill(ends);
    }

    if (store) {
        await dialog.locator('#product-store').fill(store);
    }

    if (files) {
        await fileInput(dialog).setInputFiles(files);
    }

    await submitCreate(page, dialog, name);
}

async function openDetails(page, name) {
    await card(page, name)
        .getByRole('button', { name: /^Receipts & details/ })
        .click();

    const drawer = page.getByRole('dialog', {
        name: 'Product Details & Documents',
        exact: true
    });

    await expect(drawer.getByRole('heading', { name, exact: true, level: 3 })).toBeVisible();

    return drawer;
}

function cardNames(page) {
    return page.locator('.wd-product-card h3');
}

test.beforeEach(async ({ page }) => {
    await protect(page);
    await register(page);
});

test.afterEach(async ({ page }) => {
    expect(browserErrors.get(page) || []).toEqual([]);
});

test.describe('Product form - create', () => {
    test('Empty state opens the form, and cancelling creates nothing', async ({ page }) => {
        await page.goto('/products');
        await expect(page.getByRole('heading', { name: 'No products yet' })).toBeVisible();

        await page.getByRole('button', { name: 'Add your first product' }).click();

        const dialog = formDialog(page);
        await dialog.locator('#product-name').fill('Not Saved');
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(dialog).toBeHidden();

        // Reopening starts from a clean form.
        await page.getByRole('button', { name: 'Add your first product' }).click();
        await expect(dialog.locator('#product-name')).toHaveValue('');

        await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        await expect(dialog).toBeHidden();

        await page.reload();
        await expect(page.getByRole('heading', { name: 'No products yet' })).toBeVisible();
    });

    test('Defaults: purchased today with a 12 month warranty', async ({ page }) => {
        const dialog = await openAdd(page);

        await expect(dialog.locator('#product-purchase-date')).toHaveValue(utcDate());
        await expect(dialog.locator('#product-warranty-duration')).toHaveValue('12');
        await expect(dialog.getByLabel('Warranty length unit')).toHaveAttribute('value', 'months');
        await expect(dialog.locator('input[value="duration"]')).toBeChecked();
        await expect(dialog.getByText(/^Warranty · until /)).toBeVisible();
    });

    test('Create with every field and keep it after refresh', async ({ page }) => {
        const dialog = await openAdd(page);

        await dialog.locator('#product-name').fill('Bosch Dishwasher');
        await dialog.locator('#product-store').fill('Electra');
        await dialog.locator('#product-purchase-date').fill('2026-01-15');
        await dialog.locator('#product-warranty-duration').fill('3');
        await chooseOption(dialog.getByLabel('Warranty length unit'), 'years');
        await dialog.locator('#product-notes').fill('SN-12345\nImporter warranty');

        await expect(dialog.getByText('Warranty · until Jan 15, 2029')).toBeVisible();

        await submitCreate(page, dialog, 'Bosch Dishwasher');
        await expect(page.getByText('Product added successfully')).toBeVisible();

        await page.reload();

        const saved = card(page, 'Bosch Dishwasher');
        await expect(saved.getByText('Electra')).toBeVisible();
        await expect(saved.getByText('Ends Jan 15, 2029')).toBeVisible();

        const drawer = await openDetails(page, 'Bosch Dishwasher');
        await expect(drawer.getByText(/SN-12345\s+Importer warranty/)).toBeVisible();
        await expect(drawer.getByText('No documents or receipts attached yet.')).toBeVisible();
    });

    test('Warranty length handles short months', async ({ page }) => {
        const dialog = await openAdd(page);

        await dialog.locator('#product-name').fill('Month End');
        await dialog.locator('#product-purchase-date').fill('2026-01-31');
        await dialog.locator('#product-warranty-duration').fill('1');
        await expect(dialog.getByText('Warranty · until Feb 28, 2026')).toBeVisible();

        // The server must agree with the date the form showed.
        await submitCreate(page, dialog, 'Month End');
        await expect(card(page, 'Month End').getByText('Ended Feb 28, 2026')).toBeVisible();
    });

    test('Create with an exact warranty end date', async ({ page }) => {
        const ends = utcDate(200);

        await createProduct(page, 'Exact Date', { ends });

        await expect(
            card(page, 'Exact Date').getByText(`Ends ${shortDate(ends)}`)
        ).toBeVisible();
        await expect(card(page, 'Exact Date').getByText('200', { exact: true })).toBeVisible();
    });

    test('Hebrew names are saved as typed', async ({ page }) => {
        await createProduct(page, 'מכונת כביסה', { store: 'מחסני חשמל' });

        await page.reload();
        await expect(card(page, 'מכונת כביסה').getByText('מחסני חשמל')).toBeVisible();
    });
});

test.describe('Product form - validation', () => {
    test('Name is required, and the error clears while typing', async ({ page }) => {
        const dialog = await openAdd(page);
        const error = dialog.getByText('Please enter a product name');

        await submitButton(dialog).click();
        await expect(error).toBeVisible();
        await expect(dialog.locator('#product-name')).toHaveAttribute('aria-invalid', 'true');

        await dialog.locator('#product-name').fill('   ');
        await submitButton(dialog).click();
        await expect(error).toBeVisible();

        await dialog.locator('#product-name').fill('Kettle');
        await expect(error).toBeHidden();

        await submitCreate(page, dialog, 'Kettle');
    });

    test('Purchase date is required and cannot be in the future', async ({ page }) => {
        const dialog = await openAdd(page);
        const purchased = dialog.locator('#product-purchase-date');

        await dialog.locator('#product-name').fill('Date Check');

        await purchased.fill('');
        await submitButton(dialog).click();
        await expect(dialog.getByText('Please select a purchase date')).toBeVisible();

        await purchased.fill(utcDate(2));
        await submitButton(dialog).click();
        await expect(dialog.getByText('Purchase date cannot be in the future')).toBeVisible();

        await purchased.fill(utcDate());
        await submitCreate(page, dialog, 'Date Check');
    });

    test('Warranty length must be a positive whole number', async ({ page }) => {
        const dialog = await openAdd(page);
        await dialog.locator('#product-name').fill('Length Check');

        for (const value of ['', '0', '-3', '1.5']) {
            await dialog.locator('#product-warranty-duration').fill(value);
            await submitButton(dialog).click();
            await expect(
                dialog.getByText('Warranty duration must be a positive integer'),
                `length "${value}" is rejected`
            ).toBeVisible();
        }

        await dialog.locator('#product-warranty-duration').fill('6');
        await submitCreate(page, dialog, 'Length Check');
    });

    test('Warranty end date is required and cannot precede the purchase', async ({ page }) => {
        const dialog = await openAdd(page);

        await dialog.locator('#product-name').fill('End Check');
        await dialog.locator('input[value="endDate"]').check();

        await submitButton(dialog).click();
        await expect(
            dialog.getByText('Please select a warranty expiration date')
        ).toBeVisible();

        await dialog.locator('#product-warranty-end').fill(utcDate(-1));
        await submitButton(dialog).click();
        await expect(
            dialog.getByText('Warranty expiration cannot be before the purchase date')
        ).toBeVisible();

        // The purchase day itself is allowed.
        await dialog.locator('#product-warranty-end').fill(utcDate());
        await submitCreate(page, dialog, 'End Check');
    });
});

test.describe('Product form - receipts', () => {
    test('Attach a receipt and an image, choose their types and save', async ({ page }) => {
        const dialog = await openAdd(page);

        await dialog.locator('#product-name').fill('With Files');
        await fileInput(dialog).setInputFiles([pdf(), png(), pdf('extra.pdf')]);
        await expect(dialog.getByText('3 of 5 added')).toBeVisible();

        // A PDF cannot be used as a product image.
        await dialog.getByLabel('File type for receipt.pdf').click();
        await expect(page.locator('[role="option"][data-value="ProductImage"]')).toBeDisabled();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('listbox')).toBeHidden();
        await expect(dialog).toBeVisible();

        await chooseOption(dialog.getByLabel('File type for receipt.pdf'), 'WarrantyCertificate');
        await chooseOption(dialog.getByLabel('File type for photo.png'), 'ProductImage');
        await dialog.getByRole('button', { name: 'Remove extra.pdf' }).click();
        await expect(dialog.getByText('2 of 5 added')).toBeVisible();

        await submitCreate(page, dialog, 'With Files');
        await page.reload();

        await expect(card(page, 'With Files').locator('.wd-document-count')).toHaveText('2');

        const drawer = await openDetails(page, 'With Files');
        const documents = drawer.locator('.wd-document-row');

        await expect(documents).toHaveCount(2);
        await expect(
            documents.filter({ hasText: 'receipt.pdf' }).getByText('Warranty Certificate')
        ).toBeVisible();
        await expect(
            documents.filter({ hasText: 'photo.png' }).getByText('Product Image')
        ).toBeVisible();
    });

    test('Files can be dropped on the receipts field', async ({ page }) => {
        const dialog = await openAdd(page);

        const dataTransfer = await page.evaluateHandle(() => {
            const transfer = new DataTransfer();
            transfer.items.add(
                new File(['%PDF-1.7 dropped'], 'dropped.pdf', { type: 'application/pdf' })
            );
            return transfer;
        });

        const receipts = dialog.locator('.form-dialog-upload');
        await receipts.dispatchEvent('dragover', { dataTransfer });
        await receipts.dispatchEvent('drop', { dataTransfer });

        await expect(dialog.getByText('dropped.pdf')).toBeVisible();
        await expect(dialog.getByText('1 of 5 added')).toBeVisible();
    });

    test('Unsupported, empty and oversized files are rejected', async ({ page }) => {
        const dialog = await openAdd(page);
        const input = fileInput(dialog);

        await input.setInputFiles({
            name: 'notes.txt',
            mimeType: 'text/plain',
            buffer: Buffer.from('text')
        });
        await expect(dialog.getByText(/Unsupported file type for "notes\.txt"/)).toBeVisible();

        await input.setInputFiles(pdf('empty.pdf', Buffer.alloc(0)));
        await expect(dialog.getByText('File "empty.pdf" is empty (0 bytes)')).toBeVisible();

        await input.setInputFiles(pdf('huge.pdf', Buffer.alloc(5 * 1024 * 1024 + 1)));
        await expect(dialog.getByText('File "huge.pdf" exceeds the 5MB limit')).toBeVisible();

        await expect(dialog.locator('.form-dialog-file')).toHaveCount(0);

        // A valid file clears the message.
        await input.setInputFiles(pdf());
        await expect(dialog.getByText('1 of 5 added')).toBeVisible();
        await expect(dialog.getByRole('alert')).toHaveCount(0);
    });

    test('No more than five files can be attached', async ({ page }) => {
        const dialog = await openAdd(page);
        const files = Array.from({ length: 6 }, (_, index) => pdf(`file-${index + 1}.pdf`));

        await fileInput(dialog).setInputFiles(files);
        await expect(dialog.locator('.form-dialog-file')).toHaveCount(5);
        await expect(dialog.getByText(/The limit is 5 files per product/)).toBeVisible();

        await fileInput(dialog).setInputFiles(pdf('one-more.pdf'));
        await expect(
            dialog.getByText('You can attach up to 5 documents per product')
        ).toBeVisible();
        await expect(dialog.locator('.form-dialog-file')).toHaveCount(5);
    });

    test('The server rejects a file whose content is not what it claims', async ({ page }) => {
        const dialog = await openAdd(page);

        await dialog.locator('#product-name').fill('Fake File');
        await fileInput(dialog).setInputFiles(pdf('fake.pdf', Buffer.from('not a pdf')));
        await submitButton(dialog).click();

        await expect(page.locator('.toast--error')).toBeVisible();
        await expect(dialog).toBeVisible();
        await expect(dialog.locator('#product-name')).toHaveValue('Fake File');

        await dialog.getByRole('button', { name: 'Remove fake.pdf' }).click();
        await submitCreate(page, dialog, 'Fake File');
    });
});

test.describe('Product form - saving', () => {
    test('Slow request: one product is created and the form stays locked', async ({ page }) => {
        let requests = 0;
        let release;
        const gate = new Promise(resolve => { release = resolve; });

        await page.route(productsPattern, async route => {
            if (route.request().method() === 'POST') {
                requests++;
                await gate;
            }

            await route.continue();
        });

        try {
            const dialog = await openAdd(page);
            await dialog.locator('#product-name').fill('Slow Product');
            await submitButton(dialog).dblclick();

            await expect(dialog.getByRole('button', { name: 'Saving...' })).toBeDisabled();
            await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
            await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeDisabled();

            release();

            await expect(dialog).toBeHidden();
            await expect(card(page, 'Slow Product')).toHaveCount(1);
            expect(requests).toBe(1);
        } finally {
            release();
        }
    });

    test('Network failure: keep the form and its files, then retry', async ({ page }) => {
        await page.route(productsPattern, async route => {
            if (route.request().method() === 'POST') {
                await route.abort('failed');
            } else {
                await route.continue();
            }
        });

        const dialog = await openAdd(page);
        await dialog.locator('#product-name').fill('Network Recovery');
        await fileInput(dialog).setInputFiles(pdf());
        await submitButton(dialog).click();

        await expect(page.locator('.toast--error')).toBeVisible();
        await expect(submitButton(dialog)).toBeEnabled();
        await expect(dialog.locator('#product-name')).toHaveValue('Network Recovery');
        await expect(dialog.getByText('receipt.pdf')).toBeVisible();

        await page.unroute(productsPattern);
        await submitCreate(page, dialog, 'Network Recovery');
        await expect(
            card(page, 'Network Recovery').locator('.wd-document-count')
        ).toHaveText('1');
    });

    test('An outside click or Escape does not lose what was typed', async ({ page }) => {
        const dialog = await openAdd(page);
        await dialog.locator('#product-name').fill('Still Here');

        await page.locator('.modal-overlay').click({ position: { x: 5, y: 5 } });
        await page.keyboard.press('Escape');

        await expect(dialog).toBeVisible();
        await expect(dialog.locator('#product-name')).toHaveValue('Still Here');
    });
});

async function chooseDocument(page, drawer, type, files) {
    const add = drawer.getByRole('button', { name: /^Add document/ });

    // The types stay open after a rejected file.
    if ((await add.getAttribute('aria-expanded')) === 'false') await add.click();

    const choosing = page.waitForEvent('filechooser');
    await drawer.getByRole('button', { name: type, exact: true }).click();
    await (await choosing).setFiles(files);
}

test.describe('Products - edit, documents and delete', () => {
    test('Edit a product and keep the changes after refresh', async ({ page }) => {
        const ends = utcDate(300);
        await createProduct(page, 'Before Edit', { ends, store: 'KSP', files: [pdf()] });

        const drawer = await openDetails(page, 'Before Edit');
        await expect(drawer.getByRole('button', { name: 'Edit Details' })).toHaveCount(0);
        await drawer.getByRole('button', { name: 'Close product details' }).click();
        await card(page, 'Before Edit').getByRole('button', { name: 'Edit Before Edit', exact: true }).click();

        const dialog = formDialog(page, 'Edit');
        await expect(drawer).toBeHidden();
        await expect(dialog.locator('#product-name')).toHaveValue('Before Edit');
        await expect(dialog.locator('#product-store')).toHaveValue('KSP');
        await expect(dialog.locator('#product-warranty-end')).toHaveValue(ends);
        await expect(fileInput(dialog)).toHaveCount(0);

        await dialog.locator('#product-name').fill('After Edit');
        await dialog.locator('#product-store').fill('');
        await dialog.locator('#product-notes').fill('Updated note');
        await dialog.locator('input[value="duration"]').check();
        await dialog.locator('#product-warranty-duration').fill('2');
        await chooseOption(dialog.getByLabel('Warranty length unit'), 'years');
        await dialog.getByRole('button', { name: 'Save changes', exact: true }).click();

        await expect(dialog).toBeHidden();
        await expect(page.getByText('Product updated successfully')).toBeVisible();

        await expect(drawer).toBeHidden();
        const editedDetails = await openDetails(page, 'After Edit');
        await expect(editedDetails.getByText('Updated note')).toBeVisible();

        await page.reload();
        await expect(card(page, 'Before Edit')).toHaveCount(0);

        const updated = card(page, 'After Edit');
        await expect(updated).toHaveCount(1);
        await expect(updated.getByText('KSP')).toHaveCount(0);
        await expect(updated.locator('.wd-document-count')).toHaveText('1');
    });

    test('Cancelling an edit changes nothing', async ({ page }) => {
        await createProduct(page, 'Keep Me');

        const drawer = await openDetails(page, 'Keep Me');
        await expect(drawer.getByRole('button', { name: 'Edit Details' })).toHaveCount(0);
        await drawer.getByRole('button', { name: 'Close product details' }).click();
        await card(page, 'Keep Me').getByRole('button', { name: 'Edit Keep Me', exact: true }).click();

        const dialog = formDialog(page, 'Edit');
        await dialog.locator('#product-name').fill('Changed');
        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(dialog).toBeHidden();

        await page.reload();
        await expect(card(page, 'Keep Me')).toHaveCount(1);
        await expect(card(page, 'Changed')).toHaveCount(0);
    });

    test('Upload, preview, download and delete a document', async ({ page }) => {
        await createProduct(page, 'Documents');

        const drawer = await openDetails(page, 'Documents');

        await chooseDocument(page, drawer, 'Product image', pdf('wrong.pdf'));
        await expect(
            drawer.getByText('Product image ("wrong.pdf") must be an image file (JPG, PNG, WEBP)')
        ).toBeVisible();

        await chooseDocument(page, drawer, 'Product image', png());
        await expect(page.getByText('Documents uploaded successfully')).toBeVisible();
        await expect(drawer.locator('.wd-document-row')).toHaveCount(1);
        await expect(drawer.getByText('1 of 5', { exact: true })).toBeVisible();
        await expect(drawer.getByText(/^Product image · /)).toBeVisible();
        await expect(drawer.getByText('must be an image file')).toHaveCount(0);

        await chooseDocument(page, drawer, 'Warranty certificate', [
            pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf'), pdf('d.pdf'), pdf('e.pdf')
        ]);
        await expect(
            drawer.getByText('You can add up to 4 more documents to this product')
        ).toBeVisible();

        await drawer.getByRole('button', { name: 'Preview photo.png' }).click();
        const preview = page.getByRole('dialog', { name: 'Preview: photo.png' });
        await expect(preview.getByRole('img', { name: 'photo.png' })).toBeVisible();
        await preview.getByRole('button', { name: 'Close preview' }).click();
        await expect(preview).toBeHidden();

        const downloading = page.waitForEvent('download');
        await drawer.getByRole('button', { name: 'Download photo.png' }).click();
        const download = await downloading;
        expect(download.suggestedFilename()).toBe('photo.png');
        expect((await readFile(await download.path())).equals(pngContent)).toBe(true);

        await drawer.getByRole('button', { name: 'Delete photo.png' }).click();
        await expect(drawer.locator('.wd-document-row')).toHaveCount(0);

        await page.reload();
        await expect(card(page, 'Documents').locator('.wd-document-count')).toHaveCount(0);
    });

    test('Delete asks first, and removes the product for good', async ({ page }) => {
        await createProduct(page, 'Delete Me');

        const confirmation = page.getByRole('dialog', { name: 'Delete this product?' });
        const remove = card(page, 'Delete Me').getByRole('button', { name: 'Delete Delete Me' });

        await remove.click();
        await expect(confirmation.getByText('Delete Me', { exact: true })).toBeVisible();
        await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(confirmation).toBeHidden();
        await expect(card(page, 'Delete Me')).toHaveCount(1);

        await remove.click();
        await confirmation.getByRole('button', { name: 'Yes, delete product' }).click();
        await expect(page.getByText('Product "Delete Me" deleted')).toBeVisible();
        await expect(card(page, 'Delete Me')).toHaveCount(0);

        await page.reload();
        await expect(page.getByRole('heading', { name: 'No products yet' })).toBeVisible();
    });
});

test.describe('Products - list, privacy and layout', () => {
    test('The add menu closes when something else is used', async ({ page }) => {
        await page.goto('/products');

        const add = page.getByRole('button', { name: 'Add item', exact: true });
        const option = page.getByRole('button', { name: 'Add product', exact: true });

        for (const leave of [
            () => page.getByRole('button', { name: 'Expired', exact: true }).click(),
            () => page.keyboard.press('Escape'),
            () => page.getByRole('link', { name: 'Profile', exact: true }).click()
        ]) {
            await add.click();
            await expect(option).toBeVisible();
            await leave();
            await expect(option).toBeHidden();
        }
        await expect(page).toHaveURL(/\/profile$/);

        await add.click();
        await option.click();
        await expect(formDialog(page, 'Add')).toBeVisible();
        await expect(option).toBeHidden();
    });

    test('Status, search and sort', async ({ page }) => {
        await createProduct(page, 'Camera', { purchased: utcDate(-20), ends: utcDate(400) });
        await createProduct(page, 'Blender', {
            purchased: utcDate(-10),
            ends: utcDate(12),
            store: 'Home Shop'
        });
        await createProduct(page, 'Amplifier', { purchased: utcDate(-400), ends: utcDate(-10) });

        await expect(page.getByText('3 products · 1 warranty ending soon')).toBeVisible();
        await expect(card(page, 'Blender').getByText('Expiring soon')).toBeVisible();
        await expect(card(page, 'Amplifier').getByText('Expired', { exact: true })).toBeVisible();

        // Expired products stay last in every order.
        await expect(cardNames(page)).toHaveText(['Blender', 'Camera', 'Amplifier']);

        const sort = page.getByLabel('Sort products');
        await sort.click();
        await page.getByRole('option', { name: 'Ends latest' }).click();
        await expect(cardNames(page)).toHaveText(['Camera', 'Blender', 'Amplifier']);
        await sort.click();
        await page.getByRole('option', { name: 'Name A–Z' }).click();
        await expect(cardNames(page)).toHaveText(['Blender', 'Camera', 'Amplifier']);
        await sort.click();
        await page.getByRole('option', { name: 'Oldest purchase' }).click();
        await expect(cardNames(page)).toHaveText(['Camera', 'Blender', 'Amplifier']);

        const status = page.getByRole('group', { name: 'Filter products by warranty status' });
        await status.getByRole('button', { name: 'Active', exact: true }).click();
        await expect(cardNames(page)).toHaveText(['Camera', 'Blender']);
        await status.getByRole('button', { name: 'Expiring soon' }).click();
        await expect(cardNames(page)).toHaveText(['Blender']);
        await status.getByRole('button', { name: 'Expired' }).click();
        await expect(cardNames(page)).toHaveText(['Amplifier']);
        await status.getByRole('button', { name: 'All', exact: true }).click();

        const search = page.getByLabel('Search products');
        await search.fill('home shop');
        await expect(cardNames(page)).toHaveText(['Blender']);

        await search.fill('nothing like this');
        await expect(page.getByRole('heading', { name: 'No matching products' })).toBeVisible();
        await page.getByRole('button', { name: 'Reset filters' }).click();
        await expect(cardNames(page)).toHaveCount(3);
    });

    test('Another user cannot see or open the product', async ({ page, browser }) => {
        await createProduct(page, 'Private Laptop');

        const detailResponse = page.waitForResponse(response =>
            /\/products\/[0-9a-f]{24}$/.test(new URL(response.url()).pathname) &&
            response.request().method() === 'GET'
        );
        await openDetails(page, 'Private Laptop');
        const productId = new URL((await detailResponse).url()).pathname.split('/').pop();

        const context = await browser.newContext({
            baseURL: 'http://localhost:5174',
            timezoneId: 'Asia/Jerusalem'
        });

        try {
            const stranger = await context.newPage();
            await protect(stranger);
            await register(stranger, 'QA Stranger');

            await stranger.goto(`/products?productId=${productId}`);
            await expect(stranger.locator('.toast--error')).toBeVisible();
            await expect(
                stranger.getByRole('heading', { name: 'No products yet' })
            ).toBeVisible();
            await expect(stranger.getByText('Private Laptop')).toHaveCount(0);

            expect(browserErrors.get(stranger)).toEqual([]);
        } finally {
            await context.close();
        }
    });

    for (const [label, viewport] of [
        ['Desktop', { width: 1280, height: 720 }],
        ['Mobile', { width: 390, height: 844 }]
    ]) {
        test(`${label} form fits the screen without scrolling`, async ({ page }) => {
            await page.setViewportSize(viewport);

            const dialog = await openAdd(page);
            const bounds = await dialog.boundingBox();

            expect(bounds.x).toBeGreaterThanOrEqual(0);
            expect(bounds.y).toBeGreaterThanOrEqual(0);
            expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
            expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);

            const overflow = await dialog.evaluate(element => ({
                x: element.scrollWidth - element.clientWidth,
                y: element.scrollHeight - element.clientHeight
            }));

            expect(overflow.x).toBeLessThanOrEqual(1);
            expect(overflow.y).toBeLessThanOrEqual(1);
        });
    }

    test('Every form field can be reached with the keyboard', async ({ page }) => {
        const dialog = await openAdd(page);
        await dialog.locator('#product-name').focus();

        const reached = new Set();

        for (let step = 0; step < 25; step++) {
            reached.add(await page.evaluate(() =>
                document.activeElement.id ||
                document.activeElement.getAttribute('aria-label') ||
                document.activeElement.type
            ));
            await page.keyboard.press('Tab');
        }

        expect([...reached]).toEqual(expect.arrayContaining([
            'product-name',
            'product-store',
            'product-purchase-date',
            'product-warranty-duration',
            'Warranty length unit',
            'product-notes',
            'file',
            'radio',
            'submit'
        ]));
    });
});


test.describe('UI polish regression', () => {
    test('Rename file: cancel, save, refresh and preserve original bytes', async ({ page }) => {
        await createProduct(page, 'Rename Product', {
            files: [pdf('original.pdf'), pdf('other.pdf')]
        });

        let drawer = await openDetails(page, 'Rename Product');

        await drawer.getByRole('button', { name: 'Rename original.pdf', exact: true }).click();
        await drawer.getByRole('textbox', { name: 'New file name' }).fill('discard');
        await drawer.getByRole('button', { name: 'Cancel rename' }).click();

        await expect(drawer.getByText('original.pdf', { exact: true })).toBeVisible();

        const baseName = '\u05d7\u05e9\u05d1\u05d5\u05e0\u05d9\u05ea';
        const newName = baseName + '.pdf';

        await drawer.getByRole('button', { name: 'Rename original.pdf', exact: true }).click();
        await drawer.getByRole('textbox', { name: 'New file name' }).fill(baseName);

        const responsePromise = page.waitForResponse(r =>
            r.request().method() === 'PATCH' &&
            /\/products\/[^/]+\/documents\/[^/]+$/.test(new URL(r.url()).pathname)
        );

        await drawer.getByRole('button', { name: 'Save file name' }).click();
        expect((await responsePromise).ok()).toBe(true);

        await expect(drawer.getByText(newName, { exact: true })).toBeVisible();
        await expect(drawer.getByText('other.pdf', { exact: true })).toBeVisible();

        await page.reload();
        drawer = await openDetails(page, 'Rename Product');

        await expect(drawer.getByText(newName, { exact: true })).toBeVisible();
        await expect(drawer.getByText('original.pdf', { exact: true })).toHaveCount(0);

        const downloadPromise = page.waitForEvent('download');

        await drawer.getByRole('button', {
            name: 'Download ' + newName,
            exact: true
        }).click();

        const download = await downloadPromise;
        expect(download.suggestedFilename()).toBe(newName);
        expect(await readFile(await download.path())).toEqual(pdfContent);
    });

    test('Rename file in Hebrew keeps the filename and localized feedback', async ({ page }) => {
        await createProduct(page, 'Rename Hebrew', { files: [pdf('original.pdf')] });
        await chooseOption(page.locator('.wd-language-switcher button'), 'he');
        await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
        await card(page, 'Rename Hebrew').getByRole('button', { name: /^קבלות ופרטים עבור/ }).click();
        const drawer = page.getByRole('dialog', { name: 'פרטי מוצר ומסמכים', exact: true });
        await drawer.getByRole('button', { name: 'שינוי השם של original.pdf', exact: true }).click();
        const input = drawer.getByRole('textbox', { name: 'שם קובץ חדש' });
        await input.fill('bad/name');
        await drawer.getByRole('button', { name: 'שמירת שם הקובץ' }).click();
        await expect(drawer.getByRole('alert')).toHaveText('יש להזין שם קובץ תקין.');
        await input.fill('חשבונית חדשה');
        const response = page.waitForResponse(r =>
            r.request().method() === 'PATCH' &&
            /\/products\/[^/]+\/documents\/[^/]+$/.test(new URL(r.url()).pathname)
        );
        await drawer.getByRole('button', { name: 'שמירת שם הקובץ' }).click();
        expect((await response).ok()).toBeTruthy();
        await expect(drawer.getByText('חשבונית חדשה.pdf', { exact: true })).toBeVisible();
        await expect(page.getByText('שם המסמך שונה בהצלחה', { exact: true })).toBeVisible();
    });

    test('Rename file: invalid names and unauthorized callers are rejected', async ({
        page, browser, request
    }) => {
        test.setTimeout(60000);

        await createProduct(page, 'Protected File', {
            files: [pdf('original.pdf')]
        });

        const drawer = await openDetails(page, 'Protected File');

        await drawer.getByRole('button', { name: 'Rename original.pdf', exact: true }).click();
        await drawer.getByRole('textbox', { name: 'New file name' }).fill('protected');

        const responsePromise = page.waitForResponse(r =>
            r.request().method() === 'PATCH' &&
            /\/products\/[^/]+\/documents\/[^/]+$/.test(new URL(r.url()).pathname)
        );

        await drawer.getByRole('button', { name: 'Save file name' }).click();

        const response = await responsePromise;
        expect(response.ok()).toBe(true);

        const url = response.url();
        const headers = await response.request().allHeaders();
        expect(headers.authorization).toMatch(/^Bearer /i);

        const owner = { Authorization: headers.authorization };

        for (const fileName of ['', '   ', '../outside.pdf', 'wrong.png', 'x'.repeat(256) + '.pdf']) {
            const rejected = await request.patch(url, {
                headers: owner,
                data: { fileName }
            });

            expect([400, 422]).toContain(rejected.status());
        }

        const anonymous = await request.patch(url, {
            data: { fileName: 'anonymous.pdf' }
        });

        expect(anonymous.status()).toBe(401);

        const otherContext = await browser.newContext({
            baseURL: new URL(page.url()).origin
        });

        try {
            const other = await otherContext.newPage();
            await protect(other);
            await register(other, 'Other Owner');

            const listPromise = other.waitForResponse(r =>
                r.request().method() === 'GET' &&
                r.url().startsWith(apiOrigin) &&
                new URL(r.url()).pathname.endsWith('/products')
            );

            await other.goto('/products');

            const list = await listPromise;
            const otherHeaders = await list.request().allHeaders();

            expect(otherHeaders.authorization).toMatch(/^Bearer /i);
            expect(otherHeaders.authorization).not.toBe(headers.authorization);

            const forbidden = await request.patch(url, {
                headers: { Authorization: otherHeaders.authorization },
                data: { fileName: 'stolen.pdf' }
            });

            expect([403, 404]).toContain(forbidden.status());
        } finally {
            await otherContext.close();
        }

        await page.reload();

        const saved = await openDetails(page, 'Protected File');
        await expect(saved.getByText('protected.pdf', { exact: true })).toBeVisible();
    });

    test('Five product photos and long names fit desktop and mobile', async ({ page }) => {
        test.setTimeout(60000);

        const name = 'LongProductName'.repeat(3);
        const filenames = [
            'LongFileName'.repeat(8) + '.png',
            'photo-2.png',
            'photo-3.png',
            'photo-4.png',
            'photo-5.png'
        ];

        const dialog = await openAdd(page);

        await dialog.locator('#product-name').fill(name);
        await fileInput(dialog).setInputFiles(filenames.map(n => png(n)));

        for (const fileName of filenames) {
            await chooseOption(dialog.getByLabel('File type for ' + fileName), 'ProductImage');
        }

        await submitCreate(page, dialog, name);

        for (const width of [1440, 768, 390, 320]) {
            await page.setViewportSize({ width, height: 900 });

            const productCard = card(page, name);

            await expect(productCard.locator('img.wd-thumbnail-image')).toBeVisible();

            await expect.poll(() => productCard.evaluate(el =>
                el.scrollWidth - el.clientWidth
            )).toBeLessThanOrEqual(1);

            const drawer = await openDetails(page, name);
            const photos = drawer.getByRole('button', { name: /^View product photo / });

            await expect(photos).toHaveCount(5);

            const sizes = await photos.evaluateAll(elements =>
                elements.map(el => {
                    const box = el.getBoundingClientRect();
                    return { width: box.width, height: box.height };
                })
            );

            for (const key of ['width', 'height']) {
                const values = sizes.map(size => size[key]);
                expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(2);
            }

            await expect.poll(() => drawer.evaluate(el =>
                el.scrollWidth - el.clientWidth
            )).toBeLessThanOrEqual(1);

            await expect.poll(() => page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth
            )).toBeLessThanOrEqual(1);

            await drawer.getByRole('button', { name: 'Close product details' }).click();
        }
    });

    test('Empty states work on every main page', async ({ page }) => {
        for (const [url, heading] of [
            ['/subscriptions', 'No subscriptions yet'],
            ['/products', 'No products yet'],
            ['/notifications', 'No new notifications']
        ]) {
            await page.goto(url);
            await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();

            await page.setViewportSize({ width: 320, height: 740 });

            await expect.poll(() => page.evaluate(() =>
                document.documentElement.scrollWidth - window.innerWidth
            )).toBeLessThanOrEqual(1);
        }
    });

    test('Product form actions remain compact, left aligned and usable', async ({ page }) => {
        const dialog = await openAdd(page);

        await assertResponsiveActions(page,
            dialog.locator('.form-dialog-actions'),
            { dialog, minButtons: 2 }
        );

        await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect(dialog).toBeHidden();
    });
});


test.describe('Touch controls', () => {
    test.use({
        hasTouch: true,
        viewport: { width: 390, height: 844 }
    });

    test('Touch controls have sufficiently large hit targets', async ({ page }) => {
        expect(await page.evaluate(() =>
            matchMedia('(pointer: coarse)').matches
        )).toBe(true);

        await createProduct(page, 'Touch Product', {
            files: [pdf('receipt.pdf')]
        });

        const product = card(page, 'Touch Product');

        const assertTouchTarget = async locator => {
            await expect(locator).toBeVisible();
            const bounds = await locator.boundingBox();
            expect(bounds.width).toBeGreaterThanOrEqual(43.5);
            expect(bounds.height).toBeGreaterThanOrEqual(43.5);
        };

        await assertTouchTarget(product.getByRole('button', { name: /^Receipts & details/ }));
        await assertTouchTarget(product.getByRole('button', { name: 'Edit Touch Product' }));
        await assertTouchTarget(product.getByRole('button', { name: 'Delete Touch Product' }));

        const drawer = await openDetails(page, 'Touch Product');

        for (const action of ['Rename', 'Preview', 'Download', 'Delete']) {
            await assertTouchTarget(drawer.getByRole('button', {
                name: action + ' receipt.pdf',
                exact: true
            }));
        }

        await drawer.getByRole('button', { name: 'Close product details' }).click();

        await product.getByRole('button', { name: 'Edit Touch Product' }).click();

        const edit = formDialog(page, 'Edit');

        await assertTouchTarget(edit.getByRole('button', { name: 'Save changes', exact: true }));
        await assertTouchTarget(edit.getByRole('button', { name: 'Cancel', exact: true }));
    });
});
