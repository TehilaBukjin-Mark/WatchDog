const cleanupRepository = require('../repositories/file-cleanup-task.repository');
const productRepository = require('../repositories/product.repository');
const storageService = require('./storage.service');

const REFERENCED_FILE_DELAY_MS = 24 * 60 * 60 * 1000;
const INITIAL_RETRY_DELAY_MS = 60 * 1000;
const MAX_RETRY_DELAY_MS = 24 * 60 * 60 * 1000;

const calculateRetryDelay = (attempts) => {
  return Math.min(
    INITIAL_RETRY_DELAY_MS * (2 ** attempts),
    MAX_RETRY_DELAY_MS
  );
};

const scheduleFileCleanup = async (storageId, productId) => {
  return cleanupRepository.createCleanupTask({
    storageId,
    productId,
  });
};

const REFERENCED = Symbol('referenced');

const executeCleanupTask = async (task) => {
  try {
    const isReferenced =
      await productRepository.isStorageFileReferenced(
        task.storageId
      );

    if (isReferenced) {
      await cleanupRepository.deferCleanupTask(
        task._id,
        new Date(Date.now() + REFERENCED_FILE_DELAY_MS)
      );

      return REFERENCED;
    }

    await storageService.deleteFile(task.storageId);
    await cleanupRepository.deleteCleanupTask(task._id);

    return true;
  } catch (error) {
    const nextRetryAt = new Date(
      Date.now() + calculateRetryDelay(task.attempts)
    );

    await cleanupRepository.recordCleanupFailure(
      task._id,
      error.message,
      nextRetryAt
    );

    console.error(
      'File cleanup failed',
      { taskId: task._id },
      error
    );

    return false;
  }
};

const inFlight = new Map();

const runCleanupTask = (task) => {
  const taskId = String(task._id);

  if (inFlight.has(taskId)) {
    return inFlight.get(taskId);
  }

  const execution = Promise.resolve()
    .then(() => executeCleanupTask(task))
    .finally(() => {
      inFlight.delete(taskId);
    });

  inFlight.set(taskId, execution);

  return execution;
};

const processCleanupTask = async (task, { afterDeletion = false } = {}) => {
  let result = await runCleanupTask(task);

  if (afterDeletion && result === REFERENCED) {
    result = await runCleanupTask(task);
  }

  return result === true;
};

const processPendingCleanupTasks = async () => {
  const tasks = await cleanupRepository.findDueCleanupTasks();

  for (const task of tasks) {
    try {
      await processCleanupTask(task);
    } catch (error) {
      console.error(
        'Failed to process cleanup task',
        { taskId: task._id },
        error
      );
    }
  }
};

module.exports = {
  scheduleFileCleanup,
  processCleanupTask,
  processPendingCleanupTasks,
};
