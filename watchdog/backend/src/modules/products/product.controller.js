const { requestLanguage, translateMessage } = require('../../utils/localization');
const productService = require('./product.service');

async function createProduct(req, res) {
    const product = await productService.createProduct(
        req.user._id,
        req.body,
        req.files
    );

    return res.status(201).json({
        success: true,
        data: { product },
    });
}

async function listProducts(req, res) {
    const products = await productService.listProducts(
        req.user._id
    );

    return res.status(200).json({
        success: true,
        data: { products },
    });
}

async function getProductById(req, res) {
    const product = await productService.getProductById(
        req.user._id,
        req.params.id
    );

    return res.status(200).json({
        success: true,
        data: { product },
    });
}

async function updateProduct(req, res) {
    const product = await productService.updateProduct(
        req.user._id,
        req.params.id,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { product },
    });
}

async function addDocuments(req, res) {
    const product = await productService.addDocuments(
        req.user._id,
        req.params.id,
        req.files,
        req.body?.documentTypes
    );

    return res.status(201).json({
        success: true,
        data: { product },
    });
}


async function renameDocument(req, res) {
    const product = await productService.renameDocument(
        req.user._id,
        req.params.id,
        req.params.docId,
        req.body?.fileName
    );

    return res.status(200).json({
        success: true,
        data: { product },
    });
}

async function deleteDocument(req, res) {
    const product = await productService.deleteDocument(
        req.user._id,
        req.params.id,
        req.params.docId
    );

    return res.status(200).json({
        success: true,
        data: { product },
    });
}

async function deleteProduct(req, res) {
    await productService.deleteProduct(
        req.user._id,
        req.params.id
    );

    return res.status(200).json({
        success: true,
        message: translateMessage('Product deleted successfully', requestLanguage(req)),
    });
}



async function getDocumentFile(req, res) {
    const file = await productService.getDocumentFile(
        req.user._id,
        req.params.id,
        req.params.docId
    );

    res.attachment(file.fileName);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    return res.status(200).send(file.buffer);
}

module.exports = {
    createProduct,
    listProducts,
    getProductById,
    updateProduct,
    addDocuments,
    deleteDocument,
    renameDocument,
    deleteProduct,
    getDocumentFile,
};
