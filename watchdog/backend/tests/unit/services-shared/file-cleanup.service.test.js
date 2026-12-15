const { test } = require('node:test');
const assert = require('node:assert/strict');

const service = require('../../../src/services-shared/file-cleanup.service');
const cleanupRepository = require('../../../src/repositories/file-cleanup-task.repository');
const productRepository = require('../../../src/repositories/product.repository');
const storage = require('../../../src/services-shared/storage.service');

const task = {
    _id: 'task-1',
    storageId: 'file-1',
    productId: 'product-1',
    attempts: 0,
};

test('persists a cleanup task', async t => {
    const create = t.mock.method(
        cleanupRepository,
        'createCleanupTask',
        async () => task
    );

    const result = await service.scheduleFileCleanup(
        task.storageId,
        task.productId
    );

    assert.equal(result, task);
    assert.deepEqual(create.mock.calls[0].arguments, [{
        storageId: task.storageId,
        productId: task.productId,
    }]);
});

test('deletes an unreferenced file and removes its task', async t => {
    t.mock.method(productRepository, 'isStorageFileReferenced', async () => false);

    const removeFile = t.mock.method(storage, 'deleteFile', async () => {});
    const removeTask = t.mock.method(cleanupRepository, 'deleteCleanupTask', async () => true);

    assert.equal(await service.processCleanupTask(task), true);

    assert.deepEqual(removeFile.mock.calls[0].arguments, [task.storageId]);
    assert.deepEqual(removeTask.mock.calls[0].arguments, [task._id]);
});

test('defers referenced files without deleting them', async t => {
    t.mock.method(productRepository, 'isStorageFileReferenced', async () => true);

    const defer = t.mock.method(cleanupRepository, 'deferCleanupTask', async () => {});
    const removeFile = t.mock.method(storage, 'deleteFile', async () => {});
    const removeTask = t.mock.method(cleanupRepository, 'deleteCleanupTask', async () => true);
    const failure = t.mock.method(cleanupRepository, 'recordCleanupFailure', async () => {});

    const before = Date.now();

    assert.equal(await service.processCleanupTask(task), false);

    assert.equal(removeFile.mock.callCount(), 0);
    assert.equal(removeTask.mock.callCount(), 0);
    assert.equal(failure.mock.callCount(), 0);
    assert.equal(defer.mock.callCount(), 1);
    assert.equal(defer.mock.calls[0].arguments[0], task._id);

    assert.ok(
        defer.mock.calls[0].arguments[1].getTime() >=
        before + 24 * 60 * 60 * 1000
    );
});

test('retains failed tasks and schedules a retry', async t => {
    t.mock.method(productRepository, 'isStorageFileReferenced', async () => false);

    t.mock.method(storage, 'deleteFile', async () => {
        throw new Error('Storage unavailable');
    });

    const failure = t.mock.method(cleanupRepository, 'recordCleanupFailure', async () => {});
    const removeTask = t.mock.method(cleanupRepository, 'deleteCleanupTask', async () => true);

    t.mock.method(console, 'error', () => {});

    const before = Date.now();

    assert.equal(await service.processCleanupTask(task), false);
    assert.equal(removeTask.mock.callCount(), 0);
    assert.equal(failure.mock.callCount(), 1);

    const [taskId, error, retryAt] = failure.mock.calls[0].arguments;

    assert.equal(taskId, task._id);
    assert.equal(error, 'Storage unavailable');
    assert.ok(retryAt.getTime() >= before + 60000);
});

test('does not delete files when the reference check fails', async t => {
    t.mock.method(productRepository, 'isStorageFileReferenced', async () => {
        throw new Error('Database unavailable');
    });

    const removeFile = t.mock.method(storage, 'deleteFile', async () => {});
    const failure = t.mock.method(cleanupRepository, 'recordCleanupFailure', async () => {});

    t.mock.method(console, 'error', () => {});

    assert.equal(await service.processCleanupTask(task), false);
    assert.equal(removeFile.mock.callCount(), 0);
    assert.equal(failure.mock.callCount(), 1);
});

test('shares concurrent execution of the same cleanup task', async t => {
    t.mock.method(productRepository, 'isStorageFileReferenced', async () => false);

    const removeFile = t.mock.method(storage, 'deleteFile', async () => {});
    const removeTask = t.mock.method(cleanupRepository, 'deleteCleanupTask', async () => true);

    const results = await Promise.all([
        service.processCleanupTask(task),
        service.processCleanupTask(task),
        service.processCleanupTask(task),
    ]);

    assert.deepEqual(results, [true, true, true]);
    assert.equal(removeFile.mock.callCount(), 1);
    assert.equal(removeTask.mock.callCount(), 1);
});

test('processes pending cleanup tasks', async t => {
    const tasks = [
        task,
        { ...task, _id: 'task-2', storageId: 'file-2' },
    ];

    t.mock.method(cleanupRepository, 'findDueCleanupTasks', async () => tasks);
    t.mock.method(productRepository, 'isStorageFileReferenced', async () => false);

    const removeFile = t.mock.method(storage, 'deleteFile', async () => {});
    const removeTask = t.mock.method(cleanupRepository, 'deleteCleanupTask', async () => true);

    await service.processPendingCleanupTasks();

    assert.equal(removeFile.mock.callCount(), 2);
    assert.equal(removeTask.mock.callCount(), 2);
});

test('recovers from a temporary storage failure', async t => {
    let pendingTask = { ...task };
    let storageAttempts = 0;

    t.mock.method(
        productRepository,
        'isStorageFileReferenced',
        async () => false
    );

    const removeFile = t.mock.method(
        storage,
        'deleteFile',
        async () => {
            storageAttempts++;

            if (storageAttempts === 1) {
                throw new Error('Temporary storage failure');
            }
        }
    );

    t.mock.method(
        cleanupRepository,
        'recordCleanupFailure',
        async (taskId, error, nextRetryAt) => {
            pendingTask = {
                ...pendingTask,
                attempts: pendingTask.attempts + 1,
                lastError: error,
                nextRetryAt,
            };
        }
    );

    const removeTask = t.mock.method(
        cleanupRepository,
        'deleteCleanupTask',
        async () => {
            pendingTask = null;
            return true;
        }
    );

    t.mock.method(
        cleanupRepository,
        'findDueCleanupTasks',
        async () => pendingTask ? [pendingTask] : []
    );

    t.mock.method(console, 'error', () => {});

    assert.equal(await service.processCleanupTask(task), false);
    assert.equal(pendingTask.attempts, 1);
    assert.equal(removeTask.mock.callCount(), 0);

    await service.processPendingCleanupTasks();

    assert.equal(removeFile.mock.callCount(), 2);
    assert.equal(removeTask.mock.callCount(), 1);
    assert.equal(pendingTask, null);
});

test('caps retry delay at 24 hours', async t => {
    t.mock.method(
        productRepository,
        'isStorageFileReferenced',
        async () => false
    );

    t.mock.method(storage, 'deleteFile', async () => {
        throw new Error('Storage unavailable');
    });

    const failure = t.mock.method(
        cleanupRepository,
        'recordCleanupFailure',
        async () => {}
    );

    t.mock.method(console, 'error', () => {});

    const before = Date.now();

    await service.processCleanupTask({
        ...task,
        attempts: 100,
    });

    const after = Date.now();
    const retryAt = failure.mock.calls[0].arguments[2].getTime();
    const maxDelay = 24 * 60 * 60 * 1000;

    assert.ok(retryAt >= before + maxDelay);
    assert.ok(retryAt <= after + maxDelay);
});

test('rechecks a referenced file after concurrent product deletion', async t => {
    let releaseCheck;
    let signalCheckStarted;
    let referenced = true;

    const checkStarted = new Promise(resolve => {
        signalCheckStarted = resolve;
    });

    const firstCheck = new Promise(resolve => {
        releaseCheck = resolve;
    });

    let checks = 0;

    t.mock.method(
        productRepository,
        'isStorageFileReferenced',
        async () => {
            checks++;

            if (checks === 1) {
                signalCheckStarted();
                return firstCheck;
            }

            return referenced;
        }
    );

    const defer = t.mock.method(
        cleanupRepository, 'deferCleanupTask', async () => {}
    );

    const removeFile = t.mock.method(
        storage, 'deleteFile', async () => {}
    );

    const removeTask = t.mock.method(
        cleanupRepository, 'deleteCleanupTask', async () => true
    );

    const scheduledCleanup = service.processCleanupTask(task);

    await checkStarted;

    assert.equal(removeFile.mock.callCount(), 0);

    referenced = false;

    const immediateCleanup = service.processCleanupTask(
        task,
        { afterDeletion: true }
    );

    releaseCheck(true);

    const results = await Promise.all([
        scheduledCleanup,
        immediateCleanup,
    ]);

    assert.deepEqual(results, [false, true]);
    assert.equal(checks, 2);
    assert.equal(defer.mock.callCount(), 1);
    assert.equal(removeFile.mock.callCount(), 1);
    assert.equal(removeTask.mock.callCount(), 1);
});

test('does not repeat a failed storage cleanup immediately after deletion', async t => {
    t.mock.method(
        productRepository,
        'isStorageFileReferenced',
        async () => false
    );

    const removeFile = t.mock.method(
        storage,
        'deleteFile',
        async () => {
            throw new Error('Storage unavailable');
        }
    );

    const failure = t.mock.method(
        cleanupRepository,
        'recordCleanupFailure',
        async () => {}
    );

    const removeTask = t.mock.method(
        cleanupRepository,
        'deleteCleanupTask',
        async () => true
    );

    t.mock.method(console, 'error', () => {});

    const result = await service.processCleanupTask(
        task,
        { afterDeletion: true }
    );

    assert.equal(result, false);
    assert.equal(removeFile.mock.callCount(), 1);
    assert.equal(failure.mock.callCount(), 1);
    assert.equal(removeTask.mock.callCount(), 0);
});
