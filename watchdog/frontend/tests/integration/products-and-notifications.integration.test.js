import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { TOKEN_STORAGE_KEY } from '../../src/constants/auth.constants.js';

const storage = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  writable: true,
  value: {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, val) => storage.set(key, String(val)),
    removeItem: (key) => storage.delete(key),
    clear: () => storage.clear(),
  },
});

import apiClient from '../../src/api/apiClient.js';
import {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  addProductDocuments,
  deleteProductDocument,
  deleteProduct,
  fetchDocumentBlob,
} from '../../src/api/products.api.js';
import {
  listNotifications,
  markNotificationRead,
  markNotificationAsUnread,
  markAllAsRead,
  deleteNotification,
  deleteAllNotifications,
} from '../../src/api/notifications.api.js';

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

describe('Products & Notifications API - Real HTTP Integration (Issue 4.4)', () => {
  let server;
  let originalBaseURL;
  let lastRequest = null;

  before(async () => {
    originalBaseURL = apiClient.defaults.baseURL;

    server = http.createServer(async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const rawBody = await readRawBody(req);
      const bodyText = rawBody.toString('utf8');

      lastRequest = {
        method: req.method,
        path: url.pathname,
        headers: req.headers,
        bodyText,
      };

      // enforce JWT auth on all protected routes
      if (req.headers.authorization !== 'Bearer test-jwt-token') {
        return sendJson(res, 401, {
          success: false,
          error: { code: 'UNAUTHORIZED', message: 'Missing or invalid token', details: [] },
        });
      }

      // --- Products ---
      if (req.method === 'GET' && url.pathname === '/api/v1/products') {
        return sendJson(res, 200, {
          success: true,
          data: {
            products: [
              {
                _id: 'prod-1',
                name: 'DeLonghi Coffee Machine',
                purchaseDate: '2025-12-10T00:00:00.000Z',
                warrantyEndDate: '2027-12-10T00:00:00.000Z',
                isWarrantyExpired: false,
                daysUntilExpiration: 365,
                documentsCount: 1,
              },
            ],
          },
        });
      }

      if (req.method === 'GET' && url.pathname === '/api/v1/products/prod-1') {
        return sendJson(res, 200, {
          success: true,
          data: {
            product: {
              _id: 'prod-1',
              name: 'DeLonghi Coffee Machine',
              documents: [{ _id: 'doc-1', fileName: 'receipt.pdf', mimeType: 'application/pdf', type: 'Receipt' }],
            },
          },
        });
      }

      if (req.method === 'GET' && url.pathname === '/api/v1/products/forbidden-id') {
        return sendJson(res, 403, {
          success: false,
          error: { code: 'FORBIDDEN', message: 'Access denied', details: [] },
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/v1/products') {
        if (bodyText.includes('no-warranty-product')) {
          return sendJson(res, 422, {
            success: false,
            error: { code: 'WARRANTY_REQUIRED', message: 'Warranty is required', details: [] },
          });
        }

        return sendJson(res, 201, {
          success: true,
          data: {
            product: {
              _id: 'prod-created',
              name: 'Dyson V15',
              documents: [{ _id: 'doc-new', fileName: 'dyson.png', mimeType: 'image/png', type: 'ProductImage' }],
            },
          },
        });
      }

      if (req.method === 'PUT' && url.pathname === '/api/v1/products/prod-1') {
        const parsed = JSON.parse(bodyText);
        return sendJson(res, 200, {
          success: true,
          data: { product: { _id: 'prod-1', ...parsed } },
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/v1/products/prod-full/documents') {
        return sendJson(res, 400, {
          success: false,
          error: { code: 'MAX_FILES_EXCEEDED', message: 'Maximum 5 files allowed', details: [] },
        });
      }

      if (req.method === 'POST' && url.pathname === '/api/v1/products/prod-1/documents') {
        return sendJson(res, 201, {
          success: true,
          data: {
            product: {
              _id: 'prod-1',
              documents: [
                { _id: 'doc-1', fileName: 'receipt.pdf', mimeType: 'application/pdf', type: 'Receipt' },
                { _id: 'doc-2', fileName: 'warranty.pdf', mimeType: 'application/pdf', type: 'WarrantyCertificate' },
              ],
            },
          },
        });
      }

      if (req.method === 'GET' && url.pathname === '/api/v1/products/prod-1/documents/doc-1/file') {
        const pngHeader = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        res.writeHead(200, { 'Content-Type': 'image/png' });
        return res.end(pngHeader);
      }

      if (req.method === 'DELETE' && url.pathname === '/api/v1/products/prod-1/documents/doc-1') {
        return sendJson(res, 200, {
          success: true,
          data: { product: { _id: 'prod-1', documents: [] } },
        });
      }

      if (req.method === 'DELETE' && url.pathname === '/api/v1/products/prod-1') {
        return sendJson(res, 200, {
          success: true,
          message: 'Product deleted',
        });
      }

      // --- Notifications ---
      if (req.method === 'GET' && url.pathname === '/api/v1/notifications') {
        return sendJson(res, 200, {
          success: true,
          data: {
            notifications: [
              { _id: 'notif-1', type: 'WarrantyExpiring', title: 'Warranty Expiring', isRead: false },
              { _id: 'notif-2', type: 'SubscriptionBilling', title: 'Upcoming Charge', isRead: true },
            ],
          },
          meta: { totalCount: 2, unreadCount: 1 },
        });
      }

      if (req.method === 'PATCH' && url.pathname === '/api/v1/notifications/read-all') {
        return sendJson(res, 200, {
          success: true,
          message: 'All notifications marked as read',
          data: { modifiedCount: 1 },
          meta: { unreadCount: 0 },
        });
      }

      if (req.method === 'PATCH' && url.pathname === '/api/v1/notifications/notif-1/read') {
        const { isRead = true } = bodyText ? JSON.parse(bodyText) : {};
        return sendJson(res, 200, {
          success: true,
          message: isRead ? 'Notification marked as read' : 'Notification marked as unread',
          data: {
            notification: {
              _id: 'notif-1',
              type: 'WarrantyExpiring',
              title: 'Warranty Expiring',
              isRead,
            },
          },
          meta: { unreadCount: isRead ? 0 : 1 },
        });
      }

      if (req.method === 'DELETE' && url.pathname === '/api/v1/notifications/notif-1') {
        return sendJson(res, 200, {
          success: true,
          message: 'Notification deleted',
        });
      }

      if (req.method === 'DELETE' && url.pathname === '/api/v1/notifications') {
        return sendJson(res, 200, {
          success: true,
          message: 'All notifications deleted',
          data: { deletedCount: 2 },
        });
      }

      return sendJson(res, 404, {
        success: false,
        error: { code: 'RESOURCE_NOT_FOUND', message: 'Not found', details: [] },
      });
    });

    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    apiClient.defaults.baseURL = `http://127.0.0.1:${port}/api/v1`;
  });

  after(async () => {
    apiClient.defaults.baseURL = originalBaseURL;
    await new Promise((resolve) => server.close(resolve));
  });

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(TOKEN_STORAGE_KEY, 'test-jwt-token');
    lastRequest = null;
  });

  it('lists products and retrieves product details over HTTP with Bearer token', async () => {
    const listRes = await listProducts();
    assert.equal(listRes.success, true);
    assert.equal(listRes.data.products.length, 1);
    assert.equal(lastRequest.headers.authorization, 'Bearer test-jwt-token');

    const detailRes = await getProductById('prod-1');
    assert.equal(detailRes.data.product._id, 'prod-1');
    assert.equal(detailRes.data.product.documents.length, 1);
  });

  it('creates a product with multipart/form-data including files and documentTypes', async () => {
    const sampleFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'dyson.png', {
      type: 'image/png',
    });

    const created = await createProduct(
      {
        name: 'Dyson V15',
        purchaseDate: '2026-12-01',
        warrantyDurationValue: 2,
        warrantyDurationUnit: 'years',
        storeName: 'KSP',
      },
      [{ file: sampleFile, type: 'ProductImage' }]
    );

    assert.equal(created.success, true);
    assert.equal(created.data.product._id, 'prod-created');
    assert.match(lastRequest.headers['content-type'], /^multipart\/form-data;/);
    assert.ok(lastRequest.bodyText.includes('Dyson V15'));
    assert.ok(lastRequest.bodyText.includes('warrantyDurationUnit'));
    assert.ok(lastRequest.bodyText.includes('["ProductImage"]'));
    assert.ok(lastRequest.bodyText.includes('dyson.png'));
  });

  it('updates product, uploads documents, fetches protected Blob with JWT, and deletes document & product', async () => {
    const updated = await updateProduct('prod-1', { storeName: 'iDigital', notes: 'Updated' });
    assert.equal(updated.data.product.storeName, 'iDigital');

    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'warranty.pdf', {
      type: 'application/pdf',
    });
    const uploaded = await addProductDocuments('prod-1', [
      { file: pdfFile, type: 'WarrantyCertificate' },
    ]);
    assert.equal(uploaded.data.product.documents.length, 2);
    assert.match(lastRequest.headers['content-type'], /^multipart\/form-data;/);
    assert.ok(lastRequest.bodyText.includes('["WarrantyCertificate"]'));

    const blob = await fetchDocumentBlob('prod-1', 'doc-1');
    assert.equal(
        blob instanceof Blob || Buffer.isBuffer(blob) || typeof blob === 'string',
        true
      );
      assert.ok((blob.size ?? blob.length) > 0);
    assert.equal(lastRequest.headers.authorization, 'Bearer test-jwt-token');

    const afterDocDelete = await deleteProductDocument('prod-1', 'doc-1');
    assert.equal(afterDocDelete.data.product.documents.length, 0);

    const deleted = await deleteProduct('prod-1');
    assert.equal(deleted.success, true);
  });

  it('preserves status and error envelope for 422 WARRANTY_REQUIRED, 400 MAX_FILES_EXCEEDED, and 403 FORBIDDEN', async () => {
    await assert.rejects(
      () =>
        createProduct({
          name: 'no-warranty-product',
          purchaseDate: '2026-12-01',
          warrantyDurationValue: 1,
          warrantyDurationUnit: 'years',
        }),
      (err) => err.success === false && err.status === 422 && err.error.code === 'WARRANTY_REQUIRED'
    );

    const pdfFile = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46])], 'extra.pdf', {
      type: 'application/pdf',
    });
    await assert.rejects(
      () => addProductDocuments('prod-full', [{ file: pdfFile, type: 'Receipt' }]),
      (err) => err.success === false && err.status === 400 && err.error.code === 'MAX_FILES_EXCEEDED'
    );

    await assert.rejects(
      () => getProductById('forbidden-id'),
      (err) => err.success === false && err.status === 403 && err.error.code === 'FORBIDDEN'
    );
  });

  it('forwards custom upload timeouts and preserves the default timeout', async () => {
    const observedTimeouts = [];

    const interceptorId = apiClient.interceptors.request.use((config) => {
      observedTimeouts.push(config.timeout);
      return config;
    });

    const file = new File(
      [new Uint8Array([0x25, 0x50, 0x44, 0x46])],
      'receipt.pdf',
      { type: 'application/pdf' }
    );

    const attachments = [{ file, type: 'Receipt' }];

    const payload = {
      name: 'Dyson V15',
      purchaseDate: '2026-12-01',
      warrantyDurationValue: 1,
      warrantyDurationUnit: 'years',
    };

    try {
      await createProduct(payload, attachments, { timeout: 120000 });

      await addProductDocuments(
        'prod-1',
        attachments,
        { timeout: 180000 }
      );

      await createProduct(payload, attachments);
      await addProductDocuments('prod-1', attachments);

      assert.deepEqual(observedTimeouts, [
        120000,
        180000,
        apiClient.defaults.timeout,
        apiClient.defaults.timeout,
      ]);
    } finally {
      apiClient.interceptors.request.eject(interceptorId);
    }
  });

  it('lists, marks as read or unread, deletes one, and clears all notifications over HTTP', async () => {
    const listRes = await listNotifications();
    assert.equal(listRes.data.notifications.length, 2);
    assert.equal(listRes.meta.totalCount, 2);
    assert.equal(listRes.meta.unreadCount, 1);

    const markedRead = await markNotificationRead('notif-1');
    assert.equal(lastRequest.method, 'PATCH');
    assert.equal(lastRequest.path, '/api/v1/notifications/notif-1/read');
    assert.equal(lastRequest.bodyText, '');
    assert.equal(markedRead.data.notification.isRead, true);
    assert.equal(markedRead.meta.unreadCount, 0);

    const markedUnread = await markNotificationAsUnread('notif-1');
    assert.equal(lastRequest.method, 'PATCH');
    assert.equal(lastRequest.path, '/api/v1/notifications/notif-1/read');
    assert.deepEqual(JSON.parse(lastRequest.bodyText), { isRead: false });
    assert.equal(markedUnread.data.notification.isRead, false);
    assert.equal(markedUnread.meta.unreadCount, 1);

    const markedAll = await markAllAsRead();
    assert.equal(lastRequest.method, 'PATCH');
    assert.equal(lastRequest.path, '/api/v1/notifications/read-all');
    assert.match(lastRequest.headers.authorization, /^Bearer /);
    assert.deepEqual(markedAll, {
      success: true,
      message: 'All notifications marked as read',
      data: { modifiedCount: 1 },
      meta: { unreadCount: 0 },
    });

    const delOne = await deleteNotification('notif-1');
    assert.equal(lastRequest.method, 'DELETE');
    assert.equal(lastRequest.path, '/api/v1/notifications/notif-1');
    assert.equal(delOne.success, true);
    assert.equal(delOne.message, 'Notification deleted');

    const delAll = await deleteAllNotifications();
    assert.equal(lastRequest.method, 'DELETE');
    assert.equal(lastRequest.path, '/api/v1/notifications');
    assert.equal(delAll.success, true);
    assert.equal(delAll.message, 'All notifications deleted');
    assert.equal(delAll.data.deletedCount, 2);
  });
});