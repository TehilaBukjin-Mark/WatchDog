
const mongoose = require('mongoose');

const MAX_DOCUMENTS = 5;

const DOCUMENT_TYPES = [
  'Receipt',
  'WarrantyCertificate',
  'ProductImage',
];

const documentSchema = new mongoose.Schema({
  fileName: {
    type: String,
    required: true,
    trim: true,
  },
  filePath: {
    type: String,
    required: true,
    trim: true,
  },
  storageId: {
    type: String,
    default: null,
    trim: true,
  },
  mimeType: {
    type: String,
    required: true,
    validate: {
      validator: (value) =>
        /^image\/[a-z0-9][a-z0-9.+-]*$/i.test(value) ||
        value === 'application/pdf',
      message: 'Document must be an image or PDF',
    },
  },
  type: {
    type: String,
    required: true,
    enum: DOCUMENT_TYPES,
  },
  uploadedAt: {
    type: Date,
    required: true,
    default: Date.now,
  },
});

const productSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    purchaseDate: {
      type: Date,
      required: true,
    },
    warrantyEndDate: {
      type: Date,
      required: true,
    },
    storeName: {
      type: String,
      default: null,
      trim: true,
    },
    notes: {
      type: String,
      default: null,
      trim: true,
    },
    documents: {
      type: [documentSchema],
      default: [],
      set: (value) => {
        if (value != null && !Array.isArray(value)) {
          throw new mongoose.Error.CastError(
            'Array',
            value,
            'documents'
          );
        }

        return value;
      },
      validate: [
        {
          validator: (documents) =>
            Array.isArray(documents) &&
            documents.length <= MAX_DOCUMENTS,
          message: `A product can contain up to ${MAX_DOCUMENTS} documents`,
        },
        {
          validator: (documents) =>
            Array.isArray(documents) &&
            documents.every((document) => document != null),
          message: 'Documents cannot contain null elements',
        },
      ],
    },
  },
  {
    timestamps: true,
  }
);

productSchema.index({ userId: 1, warrantyEndDate: 1 });
productSchema.index({ warrantyEndDate: 1 });

const Product = mongoose.model(
  'Product',
  productSchema,
  'products'
);

module.exports = Product;
