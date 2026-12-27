

const productRepository = require('../../repositories/product.repository');
const { AppError } = require('../../utils/AppError');
const storageService = require('../../services-shared/storage.service');
const fileCleanupService = require('../../services-shared/file-cleanup.service');

const {
    MAX_PRODUCT_DOCUMENTS,
} = require('../../constants/product.constants');

const {
    validateCreateProduct,
    validateUpdateProduct,
    validateDocuments,
} = require('./product.validation');

const {
    calculateWarrantyEndDate,
    calculateDaysUntilExpiration,
} = require('../../utils/warranty.utils');


const mongoose = require('mongoose');

async function getOwnedProduct(userId, productId) {
    if (!mongoose.isObjectIdOrHexString(productId)) {
        throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid product ID'
        );
    }

    const product = await productRepository.findProductById(productId);

    if (!product) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Product not found'
        );
    }

    if (String(product.userId) !== String(userId)) {
        throw new AppError(
            403,
            'FORBIDDEN',
            'You do not have access to this product'
        );
    }

    return product;
}

function getWarrantyStatus(warrantyEndDate, referenceDate) {
    const daysUntilExpiration = calculateDaysUntilExpiration(
        warrantyEndDate,
        referenceDate
    );

    return {
        daysUntilExpiration,
        isWarrantyExpired: daysUntilExpiration < 0,
    };
}

function formatProduct(product, referenceDate = new Date()) {
    const data = product.toObject();

    return {
        _id: data._id,
        userId: data.userId,
        name: data.name,
        purchaseDate: data.purchaseDate,
        warrantyEndDate: data.warrantyEndDate,
        storeName: data.storeName,
        notes: data.notes,
        documents: data.documents.map(document => ({
            _id: document._id,
            fileName: document.fileName,
            filePath: getDocumentUrl(data._id, document._id),
            mimeType: document.mimeType,
            type: document.type,
            uploadedAt: document.uploadedAt,
        })),
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
        ...getWarrantyStatus(data.warrantyEndDate, referenceDate),
    };
}

async function listProducts(userId) {
    const products = await productRepository.findUserProducts(userId);
    const referenceDate = new Date();

    return products.map(product => {
        const data = formatProduct(product, referenceDate);

        const {
            documents,
            updatedAt,
            ...summary
        } = data;

        const productImage = documents.find(
            document => document.type === 'ProductImage'
        );

        return {
            ...summary,
            documentsCount: documents.length,
            thumbnailUrl: productImage?.filePath ?? null,
        };
    });
}

async function getProductById(userId, productId) {
    const product = await getOwnedProduct(userId, productId);

    return formatProduct(product);
}


async function updateProduct(userId, productId, body) {
    const product = await getOwnedProduct(userId, productId);
    const validated = validateUpdateProduct(body);

    const {
        warrantyDurationValue,
        warrantyDurationUnit,
        ...updates
    } = validated;

    const purchaseDate = updates.purchaseDate ?? product.purchaseDate;

    const warrantyEndDate = resolveWarrantyEndDate(
        {
            warrantyEndDate:
                updates.warrantyEndDate ?? product.warrantyEndDate,
            warrantyDurationValue,
            warrantyDurationUnit,
        },
        purchaseDate
    );

    if (
        updates.warrantyEndDate !== undefined ||
        warrantyDurationValue !== undefined
    ) {
        updates.warrantyEndDate = warrantyEndDate;
    }

    const updatedProduct = await productRepository.updateProductById(
        productId,
        updates
    );

    if (!updatedProduct) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Product not found'
        );
    }

    return formatProduct(updatedProduct);
}

function resolveWarrantyEndDate(data, purchaseDate) {
    let warrantyEndDate = data.warrantyEndDate;

    if (data.warrantyDurationValue !== undefined) {
        try {
            warrantyEndDate = calculateWarrantyEndDate(
                purchaseDate,
                data.warrantyDurationValue,
                data.warrantyDurationUnit
            );
        } catch (error) {
            if (error instanceof RangeError) {
                throw new AppError(
                    400,
                    'VALIDATION_ERROR',
                    'Warranty duration is out of range'
                );
            }

            throw error;
        }
    }

    if (warrantyEndDate < purchaseDate) {
        throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Warranty end date cannot precede purchase date'
        );
    }

    return warrantyEndDate;
}

async function cleanupDocuments(documents, productId) {
    const results = await Promise.allSettled(
        documents.map(async document => {
            const task = await fileCleanupService.scheduleFileCleanup(
                document.storageId || document.filePath,
                productId
            );

            return fileCleanupService.processCleanupTask(task);
        })
    );

    for (const [index, result] of results.entries()) {
        if (result.status === 'rejected') {
            console.error(
                'Failed to schedule or process document cleanup:',
                documents[index].storageId,
                result.reason
            );
        }
    }
}

async function uploadDocuments(validatedDocuments, productId) {
    const uploadedDocuments = [];

    try {
        for (const { file, type } of validatedDocuments) {
            const storedFile = await storageService.uploadFile(file);

            uploadedDocuments.push({
                fileName: file.originalname,
                filePath: storedFile.filePath,
                storageId: storedFile.storageId,
                mimeType: file.mimetype,
                type,
            });
        }

        return uploadedDocuments;
    } catch (error) {
        await cleanupDocuments(uploadedDocuments, productId);
        console.error('Document upload failed:', error);

        throw new AppError(
            500,
            'INTERNAL_SERVER_ERROR',
            'Failed to store documents'
        );
    }
}

async function createProduct(userId, body, files = []) {
    const validated = validateCreateProduct(body);

    const warrantyEndDate = resolveWarrantyEndDate(
        validated,
        validated.purchaseDate
    );

    const validatedDocuments = validateDocuments(
        files,
        body?.documentTypes
    );

    //const documents = await uploadDocuments(validatedDocuments);
    const productId = new mongoose.Types.ObjectId();

    const documents = await uploadDocuments(
    validatedDocuments,
    productId
    );

    let product;

    try {
        product = await productRepository.createProduct({
            _id: productId,
            userId,
            name: validated.name,
            purchaseDate: validated.purchaseDate,
            warrantyEndDate,
            storeName: validated.storeName,
            notes: validated.notes,
            documents,
        });
    } catch (error) {
       await cleanupDocuments(documents, productId);
        throw error;
    }

    return formatProduct(product);
}


async function addDocuments(userId, productId, files = [], documentTypes) {
    const product = await getOwnedProduct(userId, productId);

    const validatedDocuments = validateDocuments(
        files,
        documentTypes,
        true
    );

    if (
        product.documents.length + validatedDocuments.length >
        MAX_PRODUCT_DOCUMENTS
    ) {
        throw new AppError(
            400,
            'MAX_FILES_EXCEEDED',
            `A product can contain up to ${MAX_PRODUCT_DOCUMENTS} documents`
        );
    }

    // const documents = await uploadDocuments(validatedDocuments);
    const documents = await uploadDocuments(
    validatedDocuments,
    productId
    );

    let updatedProduct;

    try {
        updatedProduct = await productRepository.addProductDocuments(
            productId,
            documents
        );

        if (!updatedProduct) {
            const currentProduct = await getOwnedProduct(
                userId,
                productId
            );

            if (
                currentProduct.documents.length + documents.length >
                MAX_PRODUCT_DOCUMENTS
            ) {
                throw new AppError(
                    400,
                    'MAX_FILES_EXCEEDED',
                    `A product can contain up to ${MAX_PRODUCT_DOCUMENTS} documents`
                );
            }

            throw new AppError(
                409,
                'CONFLICT',
                'Product changed during document upload'
            );
        }
    } catch (error) {
      await cleanupDocuments(documents, productId);
        throw error;
    }

    return formatProduct(updatedProduct);
}

async function scheduleDocumentCleanup(documents, productId) {
    return Promise.all(
        documents.map(document =>
            fileCleanupService.scheduleFileCleanup(
                document.storageId || document.filePath,
                productId
            )
        )
    );
}

async function processDocumentCleanup(tasks) {
    const results = await Promise.allSettled(
        tasks.map(task =>
            fileCleanupService.processCleanupTask(
                task,
                { afterDeletion: true }
            )
        )
    );

    const hasFailures = results.some(
        result =>
            result.status === 'rejected' ||
            result.value !== true
    );

    if (hasFailures) {
        console.warn(
            'Document cleanup incomplete; pending tasks will be retried'
        );
    }
}


async function renameDocument(userId, productId, docId, fileName) {
    const product = await getOwnedProduct(userId, productId);

    if (!mongoose.isObjectIdOrHexString(docId)) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Invalid document ID');
    }

    const document = product.documents.id(docId);

    if (!document) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Product or document not found'
        );
    }

    const normalized = typeof fileName === 'string'
        ? fileName.trim()
        : '';

    if (
        !normalized ||
        normalized.length > 255 ||
        normalized === '.' ||
        normalized === '..' ||
        /[<>:"\/\\|?*\u0000-\u001F\u007F]/.test(normalized)
    ) {
        throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid file name'
        );
    }

    const getExtension = name => {
        const dot = name.lastIndexOf('.');
        return dot > 0 && dot < name.length - 1
            ? name.slice(dot).toLowerCase()
            : '';
    };

    if (getExtension(normalized) !== getExtension(document.fileName)) {
        throw new AppError(
            400,
            'VALIDATION_ERROR',
            'The file extension cannot be changed'
        );
    }

    const result = await productRepository.renameProductDocument(
        userId,
        productId,
        docId,
        normalized
    );

    if (!result) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Product or document not found'
        );
    }

    return formatProduct(result);
}

async function deleteDocument(userId, productId, docId) {
    const product = await getOwnedProduct(userId, productId);

    if (!mongoose.isObjectIdOrHexString(docId)) {
        throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid document ID'
        );
    }

    const document = product.documents.id(docId);

    if (!document) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Product or document not found'
        );
    }

    const tasks = await scheduleDocumentCleanup(
        [document],
        productId
    );

    const result = await productRepository.removeProductDocument(
        productId,
        docId
    );

    if (!result) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Product or document not found'
        );
    }

    await processDocumentCleanup(tasks);

    return formatProduct(result.updatedProduct);
}

async function deleteProduct(userId, productId) {
    const product = await getOwnedProduct(userId, productId);

    const expectedDocumentIds = product.documents.map(
        document => document._id
    );

    const tasks = await scheduleDocumentCleanup(
        product.documents,
        productId
    );

    const deletedProduct =
        await productRepository.deleteProductIfDocumentsUnchanged(
            productId,
            expectedDocumentIds
        );

    if (!deletedProduct) {
        await getOwnedProduct(userId, productId);

        throw new AppError(
            409,
            'CONFLICT',
            'Product documents changed during deletion'
        );
    }

    await processDocumentCleanup(tasks);

    return true;
}

async function getDocumentFile(userId, productId, docId) {
    const product = await getOwnedProduct(userId, productId);

    if (!mongoose.isObjectIdOrHexString(docId)) {
        throw new AppError(
            400,
            'VALIDATION_ERROR',
            'Invalid document ID'
        );
    }

    const document = product.documents.id(docId);

    if (!document) {
        throw new AppError(
            404,
            'RESOURCE_NOT_FOUND',
            'Document not found'
        );
    }

    let buffer;

    try {
        buffer = await storageService.readFile(
            document.storageId || document.filePath
        );
    } catch (error) {
        console.error('Failed to read document:', error);

        throw new AppError(
            500,
            'INTERNAL_SERVER_ERROR',
            'Failed to retrieve document'
        );
    }

    return {
        buffer,
        fileName: document.fileName,
        mimeType: document.mimeType,
    };
}

function getDocumentUrl(productId, documentId) {
    return `/api/v1/products/${productId}/documents/${documentId}/file`;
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
