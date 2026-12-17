const mongoose = require('mongoose');

const fileCleanupTaskSchema = new mongoose.Schema(
  {
    storageId: {
      type: String,
      required: true,
      trim: true,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
      validate: Number.isInteger,
    },
    nextRetryAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    lastError: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

fileCleanupTaskSchema.index(
  { storageId: 1 },
  { unique: true }
);

fileCleanupTaskSchema.index({ nextRetryAt: 1 });

const FileCleanupTask = mongoose.model(
  'FileCleanupTask',
  fileCleanupTaskSchema,
  'file_cleanup_tasks'
);

module.exports = FileCleanupTask;
