const express = require('express');
const productController = require('./product.controller');
const { authMiddleware } = require('../../middlewares/auth.middleware');
const { uploadMiddleware } = require('../../middlewares/upload.middleware');
const { asyncHandler } = require('../../utils/asyncHandler');

const router = express.Router();

router.use(authMiddleware);

router.get(
    '/',
    asyncHandler(productController.listProducts)
);

router.get(
    '/:id',
    asyncHandler(productController.getProductById)
);

router.post(
    '/',
    uploadMiddleware,
    asyncHandler(productController.createProduct)
);

router.put(
    '/:id',
    asyncHandler(productController.updateProduct)
);

router.post(
    '/:id/documents',
    uploadMiddleware,
    asyncHandler(productController.addDocuments)
);

router.patch(
    '/:id/documents/:docId',
    asyncHandler(productController.renameDocument)
);

router.delete(
    '/:id/documents/:docId',
    asyncHandler(productController.deleteDocument)
);

router.delete(
    '/:id',
    asyncHandler(productController.deleteProduct)
);

router.get(
    '/:id/documents/:docId/file',
    asyncHandler(productController.getDocumentFile)
);

module.exports = router;