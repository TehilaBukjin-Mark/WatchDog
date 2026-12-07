
const express = require('express');
const productController = require('./product.controller');

const router = express.Router();

// Products routes skeleton.
// Full implementation will be added in Issue 3.3.

router.get('/', productController.listProducts);

router.get('/:id', productController.getProductById);

router.post('/', productController.createProduct);

router.put('/:id', productController.updateProduct);

router.post('/:id/documents', productController.addDocuments);

router.delete('/:id/documents/:docId', productController.deleteDocument);

router.delete('/:id', productController.deleteProduct);

module.exports = router;
