const FileCleanupTask = require('../models/file-cleanup-task.model');

const createCleanupTask = async ({ storageId, productId }) => {
  return FileCleanupTask.findOneAndUpdate(
    { storageId },
    {
      $setOnInsert: {
        storageId,
        productId,
        attempts: 0,
        nextRetryAt: new Date(),
      },
    },
    {
      upsert: true,
      new: true,
      runValidators: true,
    }
  );
};

const findDueCleanupTasks = async (now = new Date(), limit = 100) => {
  return FileCleanupTask.find({
    nextRetryAt: { $lte: now },
  })
    .sort({ nextRetryAt: 1 })
    .limit(limit);
};

const recordCleanupFailure = async (taskId, error, nextRetryAt) => {
  return FileCleanupTask.findByIdAndUpdate(
    taskId,
    {
      $inc: { attempts: 1 },
      $set: {
        lastError: String(error).slice(0, 1000),
        nextRetryAt,
      },
    },
    { new: true, runValidators: true }
  );
};

const deleteCleanupTask = async (taskId) => {
  const result = await FileCleanupTask.deleteOne({ _id: taskId });
  return result.deletedCount === 1;
};

const deferCleanupTask = async (taskId, nextRetryAt) => {
  return FileCleanupTask.findByIdAndUpdate(
    taskId,
    {
      $max: { nextRetryAt },
    },
    { new: true, runValidators: true }
  );
};

module.exports = {
  deferCleanupTask,
  createCleanupTask,
  findDueCleanupTasks,
  recordCleanupFailure,
  deleteCleanupTask,
};
