
# Issue 2.3 – Repository Test Plan

## 1. Scope

This issue implements 18 repository methods:

- Subscription Repository: 4 scheduler-related query methods.
- Product Repository: 8 methods.
- Notification Repository: 6 methods.

The scope is limited to the data access layer.

Business logic, HTTP endpoints, authorization, email delivery,
file storage operations and scheduler execution are outside
the scope of this issue.

## 2. Dependencies

| Issue | Dependency | Status at time of writing |
|-------|------------|---------------------------|
| 1.1 | Subscription model | Available |
| 1.2 | Product and Notification models | Pending merge |
| 2.2 | Existing Subscription Repository | Available through parent branch; pending merge into develop |

The current branch is based on `feat/subscription-repository`
to preserve the implementation of Issue 2.2.

Product and Notification integration tests require the actual
Mongoose models from Issue 1.2.

## 3. Test Environment

- Node.js
- Node.js built-in test runner
- Mongoose
- Local MongoDB instance
- PowerShell

No additional testing dependencies are required.

All commands must be executed from the backend directory.

### Database Safety

Integration tests use:

- A dedicated local MongoDB connection.
- A randomly generated temporary database name.
- Database identity checks before destructive operations.
- Automatic cleanup after test execution.

Never run these tests against a production database.

## 4. Test Results

### Unit Tests

| Repository | Total | Passed | Failed |
|------------|------:|-------:|-------:|
| Subscription | 49 | 49 | 0 |
| Product | 30 | 30 | 0 |
| Notification | 23 | 23 | 0 |
| Total | 102 | 102 | 0 |

All three repository implementations achieved:

- 100% line coverage.
- 100% branch coverage.
- 100% function coverage.

Coverage refers to repository source files, not the test
files themselves.

### Integration Tests

| Repository | Total | Passed | Pending |
|------------|------:|-------:|--------:|
| Subscription | 10 | 10 | 0 |
| Product | 22 | 0 | 22 |
| Notification | 27 | 0 | 27 |
| Total | 59 | 10 | 49 |

### Overall Status

- Total tests: 161.
- Passed tests: 112.
- Pending tests: 49.
- Observed failures: 0.

Product and Notification integration test files have passed
JavaScript syntax checks only.

They must not be considered passing integration tests until
executed against the actual models.

## 5. Test Coverage

### 5.1 Subscription Repository

- Billing date range queries.
- Subscriptions due for rollover.
- Offer expiration range queries.
- Expired offers requiring transition.
- Inclusive date boundaries.
- Identical start and end dates.
- Status filtering.
- Missing offers.
- Empty query results.
- Read-only query behavior.
- Required database indexes.
- Regression coverage for Issue 2.2.

### 5.2 Product Repository

- Product creation and persistence.
- Required field validation.
- Document metadata validation.
- Product lookup by ID.
- User-specific product queries.
- Warranty expiration date sorting.
- Allowed update fields.
- Unsupported and inherited update fields.
- Empty update objects.
- Update validation.
- Missing product handling.
- Maximum of five documents.
- Atomic document addition.
- Rejection of oversized document batches.
- Concurrent document additions.
- Document removal and returned metadata.
- Concurrent removal of the same document.
- Concurrent removal of different documents.
- Product deletion.
- Inclusive warranty expiration date ranges.
- Identical start and end dates.
- Empty query results.
- Read-only query behavior.
- Required database indexes.
- Database error propagation.

### 5.3 Notification Repository

- Notification creation and persistence.
- Default field values.
- Required field validation.
- Notification type validation.
- Related entity validation.
- Duplicate dedupKey handling.
- Different dedupKey values.
- Notifications without dedupKey.
- Concurrent notification creation.
- Duplicate ID error propagation.
- User-specific notification queries.
- Newest-first sorting.
- Notification lookup by ID.
- Ownership-scoped deletion.
- Concurrent deletion.
- Bulk deletion and deleted count.
- Email delivery status updates.
- Idempotent email status updates.
- Missing notification handling.
- Unique sparse dedupKey index.
- Seven-day TTL index.
- User and creation date index.
- Database error propagation.

## 6. Running Tests

### 6.1 Run All Repository Unit Tests

```powershell
node --test --experimental-test-coverage tests/unit/repositories/*.test.js
```

Expected result:

- 102 passing tests.
- Zero failures.
- 100% coverage for all three repository source files.

### 6.2 Configure Local MongoDB

Ensure the local MongoDB instance is running.

```powershell
Test-NetConnection -ComputerName 127.0.0.1 -Port 27017
```

Expected result:

```text
TcpTestSucceeded : True
```

Set the test connection URI:

```powershell
$env:WATCHDOG_TEST_MONGO_URI = "mongodb://127.0.0.1:27017"
```

The environment variable must be set again when opening
a new PowerShell session.

### 6.3 Run Subscription Integration Tests

```powershell
node --test tests/integration/repositories/subscription.repository.test.js
```

Expected result: 10 passing tests.

### 6.4 Run Product Integration Tests

Requires Issue 1.2.

```powershell
node --test tests/integration/repositories/product.repository.test.js
```

Expected result: 22 passing tests.

Current status: Pending execution.

### 6.5 Run Notification Integration Tests

Requires Issue 1.2.

```powershell
node --test tests/integration/repositories/notification.repository.test.js
```

Expected result: 27 passing tests.

Current status: Pending execution.

### 6.6 Run All Repository Integration Tests

Run only after the required models are available.

```powershell
node --test tests/integration/repositories/*.test.js
```

Expected result:

- 59 passing tests.
- Zero failures.

### 6.7 Run the Complete Repository Test Suite

After all dependencies are available:

```powershell
node --test tests/unit/repositories/*.test.js tests/integration/repositories/*.test.js
```

Expected result:

- 161 passing tests.
- Zero failures.

Expected counts represent the current test suite and may
change if additional tests are introduced.

## 7. Post-Merge Verification

### After Issue 1.2 Is Merged

- [ ] Fetch the latest changes.
- [ ] Integrate the updated develop branch into the feature branch.
- [ ] Verify that both Mongoose models are available.
- [ ] Verify model compatibility with repository contracts.
- [ ] Run Product integration tests.
- [ ] Run Notification integration tests.
- [ ] Verify document limit enforcement.
- [ ] Verify concurrent document operations.
- [ ] Verify notification deduplication.
- [ ] Verify all required database indexes.
- [ ] Run all repository unit tests.
- [ ] Run the complete integration suite.
- [ ] Update the actual test results in this document.

### After Issue 2.2 Is Merged

- [ ] Verify the feature branch contains the merged implementation.
- [ ] Resolve conflicts without removing existing repository methods.
- [ ] Verify all 14 Subscription Repository methods are preserved.
- [ ] Run all Subscription unit tests.
- [ ] Run all Subscription integration tests.
- [ ] Verify the four scheduler-related methods remain unchanged.
- [ ] Run the complete available repository test suite.
- [ ] Review the final diff against develop.

### After Issue 3.3 – Product Service

Downstream verification:

- [ ] Verify compatibility with Product Repository return values.
- [ ] Verify document limit handling.
- [ ] Verify removed document metadata is available to the service.
- [ ] Run the Product Service test suite when available.
- [ ] Run repository regression tests.

File storage and service authorization tests belong to
the Product Service implementation.

### After Issue 3.4 – Notification Service

Downstream verification:

- [ ] Verify duplicate notification handling.
- [ ] Verify ownership-scoped deletion.
- [ ] Verify emailSent update behavior.
- [ ] Run the Notification Service test suite when available.
- [ ] Run repository regression tests.

Email delivery and email failure handling belong to
the Notification Service implementation.

### After Issue 4.1 – Scheduler

Downstream verification:

- [ ] Verify compatibility with scheduler query methods.
- [ ] Verify billing and offer date boundaries.
- [ ] Verify warranty expiration queries.
- [ ] Verify notification deduplication.
- [ ] Run the Scheduler test suite when available.
- [ ] Run repository regression tests.

Scheduler execution and business transitions are outside
the scope of Issue 2.3.

## 8. Technical Decisions and Known Limitations

### Atomic Document Limit

Document addition uses a single conditional database update.

The document count condition and array update are performed
as part of the same MongoDB operation.

The maximum document count is currently defined in both
the Product model and repository.

Any future change to this limit must keep both definitions
consistent.

### Document Removal

Document removal uses two database operations:

1. Read the document metadata.
2. Conditionally remove the document using its ID.

The removal operation itself is atomic, but the complete
read-and-remove sequence is not a transaction.

The implementation assumes document IDs are unique and
document metadata is not modified concurrently.

Concurrent removal of the same document should produce
only one successful result.

### Product Update Fields

Only explicitly allowed own properties are passed to MongoDB.

Unsupported fields and inherited properties are ignored.

An empty update may still modify updatedAt due to Mongoose
timestamp behavior.

No additional business rule was introduced for empty updates.

### Notification Deduplication

Duplicate prevention relies on the unique sparse dedupKey
database index.

Only duplicate-key errors identified as dedupKey conflicts
are converted to null.

Other database and validation errors are propagated.

### Notification TTL

The seven-day TTL index is verified by integration tests.

MongoDB TTL deletion is asynchronous and does not guarantee
immediate removal at the exact expiration time.

No additional expiration filter is implemented.

The tests verify the TTL index configuration, not the actual
timing of background deletion.

### Concurrency Tests

Concurrency tests execute parallel database operations
using Promise.all.

They verify the expected outcomes for the tested scenarios
but do not prove correctness for every possible execution
order.

### Index Tests

Index tests verify index existence, field order and required
options.

They are not query performance benchmarks and do not
guarantee that MongoDB selects a specific index.

## 9. Final Acceptance Checklist

### Completed

- [x] Implement all 18 repository methods.
- [x] Preserve existing Subscription Repository functionality.
- [x] Write unit tests for all three repositories.
- [x] Pass all 102 unit tests.
- [x] Achieve 100% repository source coverage.
- [x] Pass all 10 Subscription integration tests.
- [x] Write Product integration tests.
- [x] Write Notification integration tests.
- [x] Pass syntax checks for the pending integration tests.
- [x] Perform repository implementation self-review.

### Pending

- [ ] Review final Git diff.
- [ ] Verify that no unrelated files were modified.
- [ ] Run final available unit and integration tests.
- [ ] Integrate Issue 1.2.
- [ ] Pass all 22 Product integration tests.
- [ ] Pass all 27 Notification integration tests.
- [ ] Verify compatibility after Issue 2.2 is merged.
- [ ] Pass the complete repository test suite.
- [ ] Update this document with final test results.
- [ ] Commit and push approved changes.
- [ ] Open Pull Request.
- [ ] Complete Code Review.

## 10. Current Conclusion

All repository methods required by Issue 2.3 have been
implemented.

All currently executed unit tests and Subscription
integration tests have passed.

Full integration verification remains blocked by Issue 1.2.

The issue must not be considered fully verified until
all required integration tests pass.
