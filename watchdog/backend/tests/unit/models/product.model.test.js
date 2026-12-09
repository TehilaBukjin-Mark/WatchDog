
const { test } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const Product = require('../../../src/models/product.model');

function createValidProduct(overrides = {}) {
  return {
    userId: new mongoose.Types.ObjectId(),
    name: 'Coffee Machine',
    purchaseDate: new Date('2026-01-01'),
    warrantyEndDate: new Date('2028-01-01'),
    ...overrides,
  };
}

function createValidDocument(overrides = {}) {
  return {
    fileName: 'receipt.pdf',
    filePath: 'https://example.com/receipt.pdf',
    mimeType: 'application/pdf',
    type: 'Receipt',
    ...overrides,
  };
}

test('accepts a valid product', () => {
  const product = new Product(createValidProduct());

  assert.equal(product.validateSync(), undefined);
});

test('sets default values correctly', () => {
  const product = new Product(createValidProduct());

  assert.equal(product.storeName, null);
  assert.equal(product.notes, null);
  assert.equal(product.documents.length, 0);
  assert.ok(product._id);
});

for (const field of [
  'userId',
  'name',
  'purchaseDate',
  'warrantyEndDate',
]) {
  test(`rejects a product without ${field}`, () => {
    const product = new Product(
      createValidProduct({ [field]: undefined })
    );

    const error = product.validateSync();

    assert.ok(error?.errors[field]);
  });
}

test('rejects an invalid userId', () => {
  const product = new Product(
    createValidProduct({ userId: 'invalid-id' })
  );

  assert.ok(product.validateSync()?.errors.userId);
});

for (const field of ['purchaseDate', 'warrantyEndDate']) {
  test(`rejects an invalid ${field}`, () => {
    const product = new Product(
      createValidProduct({ [field]: 'invalid-date' })
    );

    assert.ok(product.validateSync()?.errors[field]);
  });
}

test('rejects a whitespace-only product name', () => {
  const product = new Product(
    createValidProduct({ name: '   ' })
  );

  assert.ok(product.validateSync()?.errors.name);
});

test('trims product string fields', () => {
  const product = new Product(
    createValidProduct({
      name: '  Coffee Machine  ',
      storeName: '  KSP  ',
      notes: '  Two-year warranty  ',
    })
  );

  assert.equal(product.name, 'Coffee Machine');
  assert.equal(product.storeName, 'KSP');
  assert.equal(product.notes, 'Two-year warranty');
});

for (const count of [0, 1, 5]) {
  test(`accepts a product with ${count} documents`, () => {
    const product = new Product(
      createValidProduct({
        documents: Array.from(
          { length: count },
          () => createValidDocument()
        ),
      })
    );

    assert.equal(product.validateSync(), undefined);
  });
}

test('rejects a product with more than five documents', () => {
  const product = new Product(
    createValidProduct({
      documents: Array.from(
        { length: 6 },
        () => createValidDocument()
      ),
    })
  );

  assert.ok(product.validateSync()?.errors.documents);
});

test('rejects a null documents array', () => {
  const product = new Product(
    createValidProduct({ documents: null })
  );

  assert.ok(product.validateSync()?.errors.documents);
});

for (const field of [
  'fileName',
  'filePath',
  'mimeType',
  'type',
]) {
  test(`rejects a document without ${field}`, () => {
    const product = new Product(
      createValidProduct({
        documents: [
          createValidDocument({ [field]: undefined }),
        ],
      })
    );

    assert.ok(
      product.validateSync()?.errors[`documents.0.${field}`]
    );
  });
}

for (const type of [
  'Receipt',
  'WarrantyCertificate',
  'ProductImage',
]) {
  test(`accepts document type ${type}`, () => {
    const product = new Product(
      createValidProduct({
        documents: [createValidDocument({ type })],
      })
    );

    assert.equal(product.validateSync(), undefined);
  });
}

test('rejects an unsupported document type', () => {
  const product = new Product(
    createValidProduct({
      documents: [
        createValidDocument({ type: 'InvalidType' }),
      ],
    })
  );

  assert.ok(product.validateSync()?.errors['documents.0.type']);
});

for (const mimeType of [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]) {
  test(`accepts MIME type ${mimeType}`, () => {
    const product = new Product(
      createValidProduct({
        documents: [createValidDocument({ mimeType })],
      })
    );

    assert.equal(product.validateSync(), undefined);
  });
}

test('rejects an unsupported MIME type', () => {
  const product = new Product(
    createValidProduct({
      documents: [
        createValidDocument({ mimeType: 'text/plain' }),
      ],
    })
  );

  assert.ok(
    product.validateSync()?.errors['documents.0.mimeType']
  );
});

test('sets document default values correctly', () => {
  const product = new Product(
    createValidProduct({
      documents: [createValidDocument()],
    })
  );

  const document = product.documents[0];

  assert.ok(document._id);
  assert.equal(document.storageId, null);
  assert.ok(document.uploadedAt instanceof Date);
});

test('trims document string fields', () => {
  const product = new Product(
    createValidProduct({
      documents: [
        createValidDocument({
          fileName: '  receipt.pdf  ',
          filePath: '  https://example.com/receipt.pdf  ',
          storageId: '  receipt-123  ',
        }),
      ],
    })
  );

  const document = product.documents[0];

  assert.equal(document.fileName, 'receipt.pdf');
  assert.equal(document.filePath, 'https://example.com/receipt.pdf');
  assert.equal(document.storageId, 'receipt-123');
});

test('defines the required product indexes', () => {
  const indexes = Product.schema.indexes().map(([fields]) => fields);

  assert.deepEqual(indexes, [
    { userId: 1, warrantyEndDate: 1 },
    { warrantyEndDate: 1 },
  ]);
});

test('references the User model', () => {
  assert.equal(
    Product.schema.path('userId').options.ref,
    'User'
  );
});

test('enables timestamps', () => {
  assert.equal(Product.schema.options.timestamps, true);
});

test('uses the products collection', () => {
  assert.equal(Product.collection.name, 'products');
});


test('rejects null elements in the documents array', () => {
  const product = new Product(
    createValidProduct({ documents: [null] })
  );

  assert.ok(product.validateSync()?.errors.documents);
});


test('rejects an incomplete image MIME type', () => {
  const product = new Product(
    createValidProduct({
      documents: [
        createValidDocument({ mimeType: 'image/' }),
      ],
    })
  );

  assert.ok(
    product.validateSync()?.errors['documents.0.mimeType']
  );
});

test('rejects an invalid document upload date', () => {
  const product = new Product(
    createValidProduct({
      documents: [
        createValidDocument({ uploadedAt: 'invalid-date' }),
      ],
    })
  );

  assert.ok(
    product.validateSync()?.errors['documents.0.uploadedAt']
  );
});

test('rejects a null document upload date', () => {
  const product = new Product(
    createValidProduct({
      documents: [
        createValidDocument({ uploadedAt: null }),
      ],
    })
  );

  assert.ok(
    product.validateSync()?.errors['documents.0.uploadedAt']
  );
});

test('rejects a non-array documents value', () => {
  const product = new Product(
    createValidProduct({
      documents: createValidDocument(),
    })
  );

  assert.ok(product.validateSync()?.errors.documents);
});