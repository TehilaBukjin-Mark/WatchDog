const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const productRoutes = require('../../../src/modules/products/product.routes');
const productController = require('../../../src/modules/products/product.controller');
const productService = require('../../../src/modules/products/product.service');

const notificationRoutes = require('../../../src/modules/notifications/notification.routes');
const notificationController = require('../../../src/modules/notifications/notification.controller');
const notificationService = require('../../../src/modules/notifications/notification.service');

const scheduler = require('../../../src/jobs/scheduler');
const emailService = require('../../../src/services-shared/email.service');
const { uploadMiddleware } = require('../../../src/middlewares/upload.middleware');

const extractRoutes = (router) =>
  router.stack
    .filter((layer) => layer.route)
    .map((layer) => ({
      path: layer.route.path,
      methods: Object.keys(layer.route.methods).sort(),
    }));

describe('Issue 1.5 Backend Scaffold - Exports & Route Signatures', () => {
  it('exports all 8 product controller and service functions', () => {
    const expectedFns = [
      'createProduct',
      'listProducts',
      'getProductById',
      'updateProduct',
      'addDocuments',
      'deleteDocument',
      'deleteProduct',
      'getDocumentFile',
    ];

    for (const fnName of expectedFns) {
      assert.equal(typeof productController[fnName], 'function');
      assert.equal(typeof productService[fnName], 'function');
    }
  });

  it('registers all 9 product endpoints on product.routes.js', () => {
    const routes = extractRoutes(productRoutes);

    assert.deepEqual(routes, [
      { path: '/', methods: ['get'] },
      { path: '/:id', methods: ['get'] },
      { path: '/', methods: ['post'] },
      { path: '/:id', methods: ['put'] },
      { path: '/:id/documents', methods: ['post'] },
      { path: '/:id/documents/:docId', methods: ['patch'] },
      { path: '/:id/documents/:docId', methods: ['delete'] },
      { path: '/:id', methods: ['delete'] },
      { path: '/:id/documents/:docId/file', methods: ['get'] },
    ]);
  });

  it('exports all notification controller and service functions including dispatchNotification', () => {
    for (const fnName of [
      'listNotifications',
      'markNotificationRead',
      'markAllNotificationsRead',
      'deleteNotification',
      'deleteAllNotifications',
    ]) {
      assert.equal(typeof notificationController[fnName], 'function');
      assert.equal(typeof notificationService[fnName], 'function');
    }

    assert.equal(typeof notificationService.dispatchNotification, 'function');
  });

  it('registers all 5 notification endpoints on notification.routes.js', () => {
    const routes = extractRoutes(notificationRoutes);

    assert.deepEqual(routes, [
      { path: '/', methods: ['get'] },
      { path: '/read-all', methods: ['patch'] },
      { path: '/:id/read', methods: ['patch'] },
      { path: '/:id', methods: ['delete'] },
      { path: '/', methods: ['delete'] },
    ]);
  });

  it('exports scheduler, emailService and uploadMiddleware functions', () => {
    assert.equal(typeof scheduler.startScheduler, 'function');
    assert.equal(typeof scheduler.runDailyJobs, 'function');
    assert.equal(typeof emailService.sendEmail, 'function');
    assert.equal(typeof uploadMiddleware, 'function');
  });
});