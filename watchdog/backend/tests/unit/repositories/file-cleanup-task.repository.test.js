const { test, beforeEach, after } = require('node:test');
const assert = require('node:assert/strict');

const modelPath = require.resolve(
    '../../../src/models/file-cleanup-task.model'
);

const repositoryPath = require.resolve(
    '../../../src/repositories/file-cleanup-task.repository'
);

const originalModelCache = require.cache[modelPath];
const originalRepositoryCache = require.cache[repositoryPath];

const mockModel = {};

require.cache[modelPath] = {
    id: modelPath,
    filename: modelPath,
    loaded: true,
    exports: mockModel,
};

delete require.cache[repositoryPath];

const repository = require(repositoryPath);

beforeEach(() => {
    for (const key of Object.keys(mockModel)) {
        delete mockModel[key];
    }
});

after(() => {
    if (originalModelCache) {
        require.cache[modelPath] = originalModelCache;
    } else {
        delete require.cache[modelPath];
    }

    if (originalRepositoryCache) {
        require.cache[repositoryPath] = originalRepositoryCache;
    } else {
        delete require.cache[repositoryPath];
    }
});

const TASK_ID = '507f1f77bcf86cd799439011';
const PRODUCT_ID = '507f1f77bcf86cd799439012';
const STORAGE_ID = 'test-file';

const updateOptions = {
    new: true,
    runValidators: true,
};

test('creates a cleanup task using an idempotent upsert', async t => {
    const task = { _id: TASK_ID, storageId: STORAGE_ID };

    mockModel.findOneAndUpdate = t.mock.fn(async () => task);

    const before = Date.now();

    const result = await repository.createCleanupTask({
        storageId: STORAGE_ID,
        productId: PRODUCT_ID,
    });

    const [filter, update, options] =
        mockModel.findOneAndUpdate.mock.calls[0].arguments;

    assert.deepEqual(filter, { storageId: STORAGE_ID });
    assert.equal(update.$setOnInsert.storageId, STORAGE_ID);
    assert.equal(update.$setOnInsert.productId, PRODUCT_ID);
    assert.equal(update.$setOnInsert.attempts, 0);
    assert.ok(update.$setOnInsert.nextRetryAt.getTime() >= before);

    assert.deepEqual(options, {
        upsert: true,
        ...updateOptions,
    });

    assert.equal(result, task);
});

test('finds due tasks in retry order with a batch limit', async t => {
    const now = new Date();
    const tasks = [{ _id: TASK_ID }];

    const limit = t.mock.fn(async () => tasks);
    const sort = t.mock.fn(() => ({ limit }));

    mockModel.find = t.mock.fn(() => ({ sort }));

    const result = await repository.findDueCleanupTasks(now, 50);

    assert.deepEqual(
        mockModel.find.mock.calls[0].arguments,
        [{ nextRetryAt: { $lte: now } }]
    );

    assert.deepEqual(sort.mock.calls[0].arguments, [
        { nextRetryAt: 1 },
    ]);

    assert.deepEqual(limit.mock.calls[0].arguments, [50]);
    assert.equal(result, tasks);
});

test('uses a default batch limit of 100 tasks', async t => {
    const limit = t.mock.fn(async () => []);

    mockModel.find = t.mock.fn(() => ({
        sort: () => ({ limit }),
    }));

    await repository.findDueCleanupTasks();

    assert.deepEqual(limit.mock.calls[0].arguments, [100]);
});

test('records a failure and increments the attempt count', async t => {
    const nextRetryAt = new Date();

    mockModel.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.recordCleanupFailure(
        TASK_ID,
        'Storage unavailable',
        nextRetryAt
    );

    assert.deepEqual(
        mockModel.findByIdAndUpdate.mock.calls[0].arguments,
        [
            TASK_ID,
            {
                $inc: { attempts: 1 },
                $set: {
                    lastError: 'Storage unavailable',
                    nextRetryAt,
                },
            },
            updateOptions,
        ]
    );
});

test('limits stored error messages to 1000 characters', async t => {
    mockModel.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.recordCleanupFailure(
        TASK_ID,
        'x'.repeat(1500),
        new Date()
    );

    const update =
        mockModel.findByIdAndUpdate.mock.calls[0].arguments[1];

    assert.equal(update.$set.lastError.length, 1000);
});

test('defers a task without incrementing its attempts', async t => {
    const nextRetryAt = new Date();

    mockModel.findByIdAndUpdate = t.mock.fn(async () => ({}));

    await repository.deferCleanupTask(TASK_ID, nextRetryAt);

    assert.deepEqual(
        mockModel.findByIdAndUpdate.mock.calls[0].arguments,
        [
            TASK_ID,
            { $max: { nextRetryAt } },
            updateOptions,
        ]
    );
});

test('returns true when a cleanup task is deleted', async t => {
    mockModel.deleteOne = t.mock.fn(async () => ({
        deletedCount: 1,
    }));

    assert.equal(
        await repository.deleteCleanupTask(TASK_ID),
        true
    );

    assert.deepEqual(
        mockModel.deleteOne.mock.calls[0].arguments,
        [{ _id: TASK_ID }]
    );
});

test('returns false when a cleanup task no longer exists', async t => {
    mockModel.deleteOne = t.mock.fn(async () => ({
        deletedCount: 0,
    }));

    assert.equal(
        await repository.deleteCleanupTask(TASK_ID),
        false
    );
});

test('propagates database failures during task creation', async t => {
    mockModel.findOneAndUpdate = t.mock.fn(async () => {
        throw new Error('Database unavailable');
    });

    await assert.rejects(
        repository.createCleanupTask({
            storageId: STORAGE_ID,
            productId: PRODUCT_ID,
        }),
        /Database unavailable/
    );
});
