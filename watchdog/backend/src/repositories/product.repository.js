
const Product = require('../models/product.model');

const MAX_PRODUCT_DOCUMENTS = 5;

const UPDATE_OPTIONS = { new: true, runValidators: true };

const UPDATABLE_PRODUCT_FIELDS = [
    'name',
    'purchaseDate',
    'warrantyEndDate',
    'storeName',
    'notes',
];

const createProduct = async (productData) => {
    return Product.create(productData);
};

const findProductById = async (productId) => {
    return Product.findById(productId);
};

const findUserProducts = async (userId) => {
    return Product.find({ userId })
        .sort({ warrantyEndDate: 1 });
};

const updateProductById = async (productId, updateData) => {
    const updates = {};

    for (const field of UPDATABLE_PRODUCT_FIELDS) {
        if (Object.hasOwn(updateData, field)) {
            updates[field] = updateData[field];
        }
    }

    return Product.findByIdAndUpdate(
        productId,
        { $set: updates },
        UPDATE_OPTIONS
    );
};

const addProductDocuments = async (productId, newDocsArray) => {
    return Product.findOneAndUpdate(
        {
            _id: productId,
            $expr: {
                $lte: [
                    {
                        $add: [
                            { $size: '$documents' },
                            newDocsArray.length,
                        ],
                    },
                    MAX_PRODUCT_DOCUMENTS,
                ],
            },
        },
        {
            $push: {
                documents: { $each: newDocsArray },
            },
        },
        UPDATE_OPTIONS
    );
};


const removeProductDocument = async (productId, docId) => {
    const product = await Product.findOne({
        _id: productId,
        'documents._id': docId,
    });

    if (!product) {
        return null;
    }

    const removedDocument = product.documents.id(docId);

    const updatedProduct = await Product.findOneAndUpdate(
        {
            _id: productId,
            'documents._id': docId,
        },
        {
            $pull: {
                documents: { _id: docId },
            },
        },
        UPDATE_OPTIONS
    );

    if (!updatedProduct) {
        return null;
    }

    return { updatedProduct, removedDocument };
};


const deleteProductById = async (productId) => {
    const deleted = await Product.findByIdAndDelete(productId);
    return deleted !== null;
};

const findProductsWarrantyEndingBetween = async (startDate, endDate) => {
    return Product.find({
        warrantyEndDate: {
            $gte: startDate,
            $lte: endDate,
        },
    });
};

const deleteProductAndReturnDocument = async (productId) => {
    return Product.findByIdAndDelete(productId);
};

const isStorageFileReferenced = async (storageId) => {
    const product = await Product.exists({
        $or: [
            { 'documents.storageId': storageId },
            { 'documents.filePath': storageId },
        ],
    });

    return product !== null;
};

const deleteProductIfDocumentsUnchanged = async (
    productId,
    expectedDocumentIds
) => {
    const filter = {
        _id: productId,
        documents: {
            $size: expectedDocumentIds.length,
        },
    };

    if (expectedDocumentIds.length > 0) {
        filter['documents._id'] = {
            $all: expectedDocumentIds,
        };
    }

    return Product.findOneAndDelete(filter);
};

const findAccessibleProductIds = async (userId, productIds) => {
    return Product.find({
        _id: { $in: productIds },
        userId,
    }).distinct('_id');
};


const renameProductDocument = async (userId, productId, docId, fileName) => {
    return Product.findOneAndUpdate(
        {
            _id: productId,
            userId,
            'documents._id': docId
        },
        {
            $set: {
                'documents.$.fileName': fileName
            }
        },
        UPDATE_OPTIONS
    );
};

module.exports = {
    findAccessibleProductIds,
    deleteProductIfDocumentsUnchanged,
    isStorageFileReferenced,
    createProduct,
    findProductById,
    findUserProducts,
    updateProductById,
    addProductDocuments,
    removeProductDocument,
    renameProductDocument,
    deleteProductById,
    findProductsWarrantyEndingBetween,
    deleteProductAndReturnDocument,
};
