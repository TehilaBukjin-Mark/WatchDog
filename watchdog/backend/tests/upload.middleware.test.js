
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

const { uploadMiddleware } = require('../src/middlewares/upload.middleware');
const { errorMiddleware } = require('../src/middlewares/error.middleware');

let server;
let baseUrl;

before(async () => {
    const app = express();

    app.post('/upload', uploadMiddleware, (req, res) => {
        res.status(200).json({
            success: true,
            fileCount: req.files.length,
            fileNames: req.files.map(file => file.originalname)
        });
    });

    app.use(errorMiddleware);

    await new Promise((resolve) => {
        server = app.listen(0, '127.0.0.1', resolve);
    });

    baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
    await new Promise((resolve) => {
        server.close(resolve);
    });
});

test('accepts a request without files', async () => {
    const form = new FormData();

    form.append('name', 'Laptop');

    const response = await fetch(`${baseUrl}/upload`, {
        method: 'POST',
        body: form
    });

    const body = await response.json();

    assert.equal(response.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.fileCount, 0);
});


async function sendFiles(count, size, mimeType) {
    const form = new FormData();

    for (let i = 0; i < count; i++) {
        const file = new Blob(
            [Buffer.alloc(size)],
            { type: mimeType }
        );

        form.append('files', file, `file-${i}`);
    }

    const response = await fetch(`${baseUrl}/upload`, {
        method: 'POST',
        body: form
    });

    const body = await response.json();

    return { status: response.status, body };
}

test('accepts a JPEG file', async () => {
    const { status, body } = await sendFiles(1, 1024, 'image/jpeg');

    assert.equal(status, 200);
    assert.equal(body.fileCount, 1);
});

test('accepts a PDF file', async () => {
    const { status, body } = await sendFiles(1, 1024, 'application/pdf');

    assert.equal(status, 200);
    assert.equal(body.fileCount, 1);
});

test('accepts five files', async () => {
    const { status, body } = await sendFiles(5, 1024, 'image/png');

    assert.equal(status, 200);
    assert.equal(body.fileCount, 5);
});

test('rejects more than five files', async () => {
    const { status, body } = await sendFiles(6, 1024, 'image/png');

    assert.equal(status, 400);
    assert.equal(body.error.code, 'MAX_FILES_EXCEEDED');
});

test('accepts a file of exactly 5 MiB', async () => {
    const { status, body } = await sendFiles(
        1, 5 * 1024 * 1024, 'application/pdf'
    );

    assert.equal(status, 200);
    assert.equal(body.fileCount, 1);
});

test('rejects a file larger than 5 MiB', async () => {
    const { status, body } = await sendFiles(
        1, 5 * 1024 * 1024 + 1, 'application/pdf'
    );

    assert.equal(status, 400);
    assert.equal(body.error.code, 'FILE_TOO_LARGE');
});

test('rejects an unsupported file type', async () => {
    const { status, body } = await sendFiles(1, 1024, 'application/zip');

    assert.equal(status, 400);
    assert.equal(body.error.code, 'INVALID_FILE_TYPE');
});


const filenameCases = [
    'receipt.pdf',
    '\u05d3\u05d5\u05d2\u05de\u05d0\u05d5\u05ea 05.pdf',
    'receipt-\u05e7\u05d1\u05dc\u05d4.pdf',
    'caf\u00e9.pdf',
    '\u6587\u4ef6.pdf',
    'receipt-\u{1F4C4} (05).pdf'
];

for (const fileName of filenameCases) {
    test('preserves uploaded filename: ' + fileName, async () => {
        const form = new FormData();
        const file = new Blob(
            [Buffer.alloc(1024)],
            { type: 'application/pdf' }
        );

        form.append('files', file, fileName);

        const response = await fetch(baseUrl + '/upload', {
            method: 'POST',
            body: form
        });

        const body = await response.json();

        assert.equal(response.status, 200);
        assert.equal(body.fileCount, 1);
        assert.deepEqual(body.fileNames, [fileName]);
    });
}
