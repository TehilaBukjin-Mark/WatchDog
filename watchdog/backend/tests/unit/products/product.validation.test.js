const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const {
    validateCreateProduct,
    validateUpdateProduct,
    validateWarranty,
    validateDocuments,
} = require('../../../src/modules/products/product.validation');

const {
    MAX_FILE_SIZE,
} = require('../../../src/constants/product.constants');

function validProduct(overrides = {}) {
    return {
        name: 'Laptop',
        purchaseDate: '2026-01-15',
        warrantyDurationValue: 2,
        warrantyDurationUnit: 'years',
        ...overrides,
    };
}

function expectError(fn, code, statusCode = 400) {
    assert.throws(fn, error => {
        assert.equal(error.code, code);
        assert.equal(error.statusCode, statusCode);
        return true;
    });
}

function createFile(mimetype = 'image/jpeg', size = 32) {
    const signatures = {
        'image/jpeg': Buffer.from([0xff, 0xd8, 0xff]),
        'image/png': Buffer.from([
            0x89, 0x50, 0x4e, 0x47,
            0x0d, 0x0a, 0x1a, 0x0a,
        ]),
        'image/webp': Buffer.from('RIFF0000WEBP'),
        'application/pdf': Buffer.from('%PDF-1.7'),
    };

    const buffer = Buffer.alloc(size);

    if (signatures[mimetype]) {
        signatures[mimetype].copy(buffer);
    }

    return {
        originalname: 'test-file',
        mimetype,
        size,
        buffer,
    };
}

describe('validateCreateProduct', () => {
    it('accepts a valid product', () => {
        const result = validateCreateProduct(validProduct());

        assert.equal(result.name, 'Laptop');
        assert.equal(
            result.purchaseDate.toISOString(),
            '2026-01-15T00:00:00.000Z'
        );
        assert.equal(result.warrantyDurationValue, 2);
        assert.equal(result.warrantyDurationUnit, 'years');
    });

    it('trims string fields', () => {
        const result = validateCreateProduct(validProduct({
            name: '  Laptop  ',
            storeName: '  Store  ',
            notes: '  Test notes  ',
        }));

        assert.equal(result.name, 'Laptop');
        assert.equal(result.storeName, 'Store');
        assert.equal(result.notes, 'Test notes');
    });

    it('defaults optional fields to null', () => {
        const result = validateCreateProduct(validProduct());

        assert.equal(result.storeName, null);
        assert.equal(result.notes, null);
    });

    it('rejects a missing name', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                name: undefined,
            })),
            'VALIDATION_ERROR'
        );
    });

    it('rejects an empty name', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                name: '   ',
            })),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a non-string name', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                name: 123,
            })),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a missing purchase date', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                purchaseDate: undefined,
            })),
            'VALIDATION_ERROR'
        );
    });

    it('rejects an invalid calendar date', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                purchaseDate: '2026-02-30',
            })),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a non-ISO date', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                purchaseDate: '15/01/2026',
            })),
            'VALIDATION_ERROR'
        );
    });

    it('rejects invalid optional fields', () => {
        expectError(
            () => validateCreateProduct(validProduct({
                notes: 123,
            })),
            'VALIDATION_ERROR'
        );
    });

    it('ignores fields outside the allowed input', () => {
        const result = validateCreateProduct(validProduct({
            userId: 'another-user',
            documents: [],
            isWarrantyExpired: true,
        }));

        assert.equal(Object.hasOwn(result, 'userId'), false);
        assert.equal(Object.hasOwn(result, 'documents'), false);
        assert.equal(
            Object.hasOwn(result, 'isWarrantyExpired'),
            false
        );
    });
});

describe('validateUpdateProduct', () => {
    it('accepts a partial update', () => {
        assert.deepEqual(
            validateUpdateProduct({ name: 'New name' }),
            { name: 'New name' }
        );
    });

    it('allows clearing optional fields', () => {
        assert.deepEqual(
            validateUpdateProduct({
                storeName: null,
                notes: '',
            }),
            {
                storeName: null,
                notes: null,
            }
        );
    });

    it('normalizes an updated purchase date', () => {
        const result = validateUpdateProduct({
            purchaseDate: '2026-03-01',
        });

        assert.equal(
            result.purchaseDate.toISOString(),
            '2026-03-01T00:00:00.000Z'
        );
    });

    it('rejects an empty update', () => {
        expectError(
            () => validateUpdateProduct({}),
            'VALIDATION_ERROR'
        );
    });

    it('rejects an update containing only protected fields', () => {
        expectError(
            () => validateUpdateProduct({
                userId: 'another-user',
                documents: [],
            }),
            'VALIDATION_ERROR'
        );
    });

    it('ignores protected fields in a valid update', () => {
        assert.deepEqual(
            validateUpdateProduct({
                name: 'Laptop',
                userId: 'another-user',
            }),
            { name: 'Laptop' }
        );
    });

    it('rejects an invalid updated name', () => {
        expectError(
            () => validateUpdateProduct({ name: null }),
            'VALIDATION_ERROR'
        );
    });

    it('rejects an invalid updated date', () => {
        expectError(
            () => validateUpdateProduct({
                purchaseDate: 'invalid',
            }),
            'VALIDATION_ERROR'
        );
    });
});

describe('validateWarranty', () => {
    it('accepts a direct warranty end date', () => {
        const result = validateWarranty({
            warrantyEndDate: '2028-01-15',
        }, true);

        assert.equal(
            result.warrantyEndDate.toISOString(),
            '2028-01-15T00:00:00.000Z'
        );
    });

    it('accepts a duration in months', () => {
        assert.deepEqual(
            validateWarranty({
                warrantyDurationValue: 6,
                warrantyDurationUnit: 'months',
            }),
            {
                warrantyDurationValue: 6,
                warrantyDurationUnit: 'months',
            }
        );
    });

    it('normalizes multipart duration strings', () => {
        const result = validateWarranty({
            warrantyDurationValue: '2',
            warrantyDurationUnit: 'years',
        });

        assert.equal(result.warrantyDurationValue, 2);
    });

    it('accepts omitted warranty fields during updates', () => {
        assert.deepEqual(validateWarranty({}), {});
    });

    it('rejects missing required warranty information', () => {
        expectError(
            () => validateWarranty({}, true),
            'WARRANTY_REQUIRED',
            422
        );
    });

    it('rejects conflicting warranty inputs', () => {
        expectError(
            () => validateWarranty({
                warrantyEndDate: '2028-01-15',
                warrantyDurationValue: 2,
                warrantyDurationUnit: 'years',
            }),
            'VALIDATION_ERROR'
        );
    });

    it('rejects an invalid end date', () => {
        expectError(
            () => validateWarranty({
                warrantyEndDate: '2026-02-30',
            }),
            'VALIDATION_ERROR'
        );
    });

    for (const value of [
        0, -1, 1.5, 'abc', '', null, true,
        Infinity, Number.MAX_SAFE_INTEGER + 1,
    ]) {
        it(`rejects invalid duration: ${String(value)}`, () => {
            expectError(
                () => validateWarranty({
                    warrantyDurationValue: value,
                    warrantyDurationUnit: 'months',
                }),
                'VALIDATION_ERROR'
            );
        });
    }

    it('rejects unsupported duration units', () => {
        expectError(
            () => validateWarranty({
                warrantyDurationValue: 2,
                warrantyDurationUnit: 'days',
            }),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a missing duration unit', () => {
        expectError(
            () => validateWarranty({
                warrantyDurationValue: 2,
            }),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a missing duration value', () => {
        expectError(
            () => validateWarranty({
                warrantyDurationUnit: 'years',
            }),
            'VALIDATION_ERROR'
        );
    });
});

describe('validateDocuments', () => {
    it('accepts no files when optional', () => {
        assert.deepEqual(validateDocuments(), []);
    });

    it('rejects no files when required', () => {
        expectError(
            () => validateDocuments([], undefined, true),
            'VALIDATION_ERROR'
        );
    });

    for (const mimetype of [
        'image/jpeg',
        'image/png',
        'image/webp',
        'application/pdf',
    ]) {
        it(`accepts the expected signature for ${mimetype}`, () => {
            const file = createFile(mimetype);
            const result = validateDocuments([file]);

            assert.equal(result.length, 1);
            assert.equal(result[0].file, file);
            assert.equal(result[0].type, 'Receipt');
        });
    }

    it('accepts five files', () => {
        const files = Array.from(
            { length: 5 },
            () => createFile()
        );

        assert.equal(validateDocuments(files).length, 5);
    });

    it('rejects more than five files', () => {
        const files = Array.from(
            { length: 6 },
            () => createFile()
        );

        expectError(
            () => validateDocuments(files),
            'MAX_FILES_EXCEEDED'
        );
    });

    it('accepts a file at the exact size limit', () => {
        const file = createFile('image/jpeg', MAX_FILE_SIZE);

        assert.equal(validateDocuments([file]).length, 1);
    });

    it('rejects a file exceeding the size limit', () => {
        const file = createFile(
            'image/jpeg',
            MAX_FILE_SIZE + 1
        );

        expectError(
            () => validateDocuments([file]),
            'FILE_TOO_LARGE'
        );
    });

    it('rejects an unsupported MIME type', () => {
        expectError(
            () => validateDocuments([
                createFile('application/zip'),
            ]),
            'INVALID_FILE_TYPE'
        );
    });

    it('rejects a mismatched file signature', () => {
        const file = createFile('application/pdf');
        file.mimetype = 'image/jpeg';

        expectError(
            () => validateDocuments([file]),
            'INVALID_FILE_TYPE'
        );
    });

    it('rejects an incomplete file signature', () => {
        expectError(
            () => validateDocuments([
                createFile('image/png', 3),
            ]),
            'INVALID_FILE_TYPE'
        );
    });

    it('rejects an empty file', () => {
        expectError(
            () => validateDocuments([
                createFile('image/jpeg', 0),
            ]),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a missing file buffer', () => {
        expectError(
            () => validateDocuments([
                { mimetype: 'image/jpeg' },
            ]),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a non-array files input', () => {
        expectError(
            () => validateDocuments({}),
            'VALIDATION_ERROR'
        );
    });

    it('parses document types from JSON', () => {
        const files = [
            createFile('image/png'),
            createFile('application/pdf'),
        ];

        const result = validateDocuments(
            files,
            '["ProductImage","WarrantyCertificate"]'
        );

        assert.deepEqual(
            result.map(document => document.type),
            ['ProductImage', 'WarrantyCertificate']
        );
    });

    it('accepts document types as an array', () => {
        const result = validateDocuments(
            [createFile()],
            ['ProductImage']
        );

        assert.equal(result[0].type, 'ProductImage');
    });

    it('rejects malformed document types JSON', () => {
        expectError(
            () => validateDocuments([createFile()], '[invalid'),
            'VALIDATION_ERROR'
        );
    });

    it('rejects document types that are not an array', () => {
        expectError(
            () => validateDocuments([createFile()], '{}'),
            'VALIDATION_ERROR'
        );
    });

    it('rejects mismatched document type counts', () => {
        expectError(
            () => validateDocuments([createFile()], []),
            'VALIDATION_ERROR'
        );
    });

    it('rejects unsupported document types', () => {
        expectError(
            () => validateDocuments(
                [createFile()],
                ['UnknownType']
            ),
            'VALIDATION_ERROR'
        );
    });

    it('rejects a PDF as a product image', () => {
        expectError(
            () => validateDocuments(
                [createFile('application/pdf')],
                ['ProductImage']
            ),
            'VALIDATION_ERROR'
        );
    });

    it('does not mutate the original file', () => {
        const file = createFile();
        const originalBuffer = Buffer.from(file.buffer);

        validateDocuments([file], ['Receipt']);

        assert.deepEqual(file.buffer, originalBuffer);
        assert.equal(file.mimetype, 'image/jpeg');
        assert.equal(Object.hasOwn(file, 'type'), false);
    });
});

describe('Purchase date regression', () => {
    function dateAtOffset(offset) {
        const date = new Date();
        date.setUTCDate(date.getUTCDate() + offset);
        return date.toISOString().slice(0, 10);
    }

    it('rejects a future purchase date on create', () => {
        assert.throws(
            () => validateCreateProduct(validProduct({
                purchaseDate: dateAtOffset(1),
            })),
            {
                code: 'VALIDATION_ERROR',
                statusCode: 400,
                message: 'Purchase date cannot be in the future',
            }
        );
    });

    it('rejects a future purchase date on update', () => {
        assert.throws(
            () => validateUpdateProduct({
                purchaseDate: dateAtOffset(1),
            }),
            {
                code: 'VALIDATION_ERROR',
                statusCode: 400,
                message: 'Purchase date cannot be in the future',
            }
        );
    });

    it('accepts today as purchase date on create', () => {
        const today = dateAtOffset(0);
        const result = validateCreateProduct(validProduct({
            purchaseDate: today,
        }));

        assert.equal(
            result.purchaseDate.toISOString(),
            today + 'T00:00:00.000Z'
        );
    });

    it('accepts today as purchase date on update', () => {
        const today = dateAtOffset(0);
        const result = validateUpdateProduct({
            purchaseDate: today,
        });

        assert.equal(
            result.purchaseDate.toISOString(),
            today + 'T00:00:00.000Z'
        );
    });

    it('accepts a past purchase date', () => {
        const yesterday = dateAtOffset(-1);
        const result = validateCreateProduct(validProduct({
            purchaseDate: yesterday,
        }));

        assert.equal(
            result.purchaseDate.toISOString(),
            yesterday + 'T00:00:00.000Z'
        );
    });

    it('allows a future warranty expiration date', () => {
        const future = dateAtOffset(365);
        const result = validateCreateProduct({
            name: 'Laptop',
            purchaseDate: dateAtOffset(0),
            warrantyEndDate: future,
        });

        assert.equal(
            result.warrantyEndDate.toISOString(),
            future + 'T00:00:00.000Z'
        );
    });
});
