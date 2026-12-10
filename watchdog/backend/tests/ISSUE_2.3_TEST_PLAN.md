# Issue 2.3 - Repository Test Plan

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

| Issue | Dependency | Status |
|---|---|---|
| 1.1 | Subscription model | Merged and verified |
| 1.2 | Product and Notification models | Merged and verified |
| 2.1 | User Repository | Merged and verified |
| 2.2 | Existing Subscription Repository | Merged and verified |

The feature branch was originally based on
`feat/subscription-repository` to preserve Issue 2.2.

The branch has since been synchronized with develop.
All merge conflicts have been resolved.

All required dependencies are available.

## 3. Test Environment

- Node.js 22.15.0.
- Node.js built-in test runner.
- Mongoose.
- Local MongoDB instance.
- PowerShell.

No additional testing dependencies are required.

All commands must be executed from the backend directory.

### Database Safety

Integration tests use:

- A dedicated local MongoDB connection.
- Randomly generated temporary database names.
- Database identity checks before destructive operations.
- Automatic cleanup after test execution.

Never run these tests against a production database.

## 4. Test Results

Verification date: 2026-12-10.

### Repository Unit Tests

| Repository | Total | Passed | Failed |
|---|---:|---:|---:|
| Subscription | 49 | 49 | 0 |
| Product | 30 | 30 | 0 |
| Notification | 23 | 23 | 0 |
| **Total** | **102** | **102** | **0** |

### Repository Source Coverage

| Repository | Lines | Branches | Functions |
|---|---:|---:|---:|
| Subscription | 100% | 100% | 100% |
| Product | 100% | 100% | 100% |
| Notification | 100% | 100% | 100% |

Coverage refers to repository source files,
not the test files themselves.

### Repository Integration Tests

All integration tests were executed against
a real local MongoDB instance.

| Repository | Total | Passed | Failed |
|---|---:|---:|---:|
| Subscription | 13 | 13 | 0 |
| Product | 22 | 22 | 0 |
| Notification | 27 | 27 | 0 |
| **Total** | **62** | **62** | **0** |

### Tests Added by Issue 2.3

| Component | Unit | Integration | Total |
|---|---:|---:|---:|
| Subscription Scheduler | 12 | 4 | 16 |
| Product Repository | 30 | 22 | 52 |
| Notification Repository | 23 | 27 | 50 |
| **Total** | **65** | **53** | **118** |

All 118 tests introduced by Issue 2.3 passed.

### Full Backend Regression Results

| Test suite | Passed | Failed | Skipped |
|---|---:|---:|---:|
| Unit | 248 | 0 | 0 |
| Integration | 133 | 0 | 0 |
| **Total** | **381** | **0** | **0** |

The regression suite includes:

- 118 tests introduced by Issue 2.3.
- 263 existing tests from previous issues.

All executed tests passed after synchronization
with develop and conflict resolution.

The local merge was completed in commit `f9f3e8c`.

Actual MongoDB TTL deletion was also verified
successfully by existing model integration tests.

The regression results cover tests under
`tests/unit` and `tests/integration`.

Frontend tests, standalone tests outside these
directories and full-system E2E tests are not
included in these results.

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
- Database error propagation.
- Regression coverage for Issue 2.2.
- Compatibility with Issue 2.1 User Repository.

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

### 6.1 Run Repository Unit Tests

```powershell
node --test --experimental-test-coverage "tests/unit/repositories/*.test.js"
```

Expected result:

- 102 passing tests.
- Zero failures.
- 100% line, branch and function coverage
  for all three repository source files.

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

The environment variable must be set again
when opening a new PowerShell session.

### 6.3 Run Subscription Integration Tests

```powershell
node --test tests/integration/repositories/subscription.repository.test.js
```

Verified result: 13 passing tests.

Includes:

- 6 original Issue 2.2 integration tests.
- 3 cross-repository integration tests.
- 4 Issue 2.3 scheduler query integration tests.

### 6.4 Run Product Integration Tests

```powershell
node --test tests/integration/repositories/product.repository.test.js
```

Expected result: 22 passing tests.

All 22 tests passed in the final integration suite.

### 6.5 Run Notification Integration Tests

```powershell
node --test tests/integration/repositories/notification.repository.test.js
```

Expected result: 27 passing tests.

All 27 tests passed in the final integration suite.

### 6.6 Run Repository Integration Tests

```powershell
node --test "tests/integration/repositories/*.test.js"
```

Expected result:

- 62 passing tests.
- Zero failures.

### 6.7 Run the Combined Repository Test Suite

```powershell
node --test "tests/unit/repositories/*.test.js" "tests/integration/repositories/*.test.js"
```

Expected result:

- 102 unit tests.
- 62 integration tests.
- 164 passing tests.
- Zero failures.

These repository-specific counts are included
in the broader regression results.

### 6.8 Run Full Backend Regression Tests

Run all unit tests with coverage:

```powershell
node --test --experimental-test-coverage "tests/unit/**/*.test.js"
```

Verified result: 248 passing tests.

Run all integration tests:

```powershell
node --test "tests/integration/**/*.test.js"
```

Verified result: 133 passing tests.

Combined result:

- 381 passing tests.
- Zero failures.
- Zero skipped tests.
- 100% line, branch and function coverage
  for all three Issue 2.3 repository source files.

The notification TTL integration test may take
several minutes because MongoDB performs
background expiration asynchronously.

Test counts may increase as additional issues
are merged into the project.

## 7. Post-Merge Verification

### After Issue 1.2 Is Merged

- [x] Fetch the latest changes.
- [x] Integrate the updated develop branch.
- [x] Verify that both Mongoose models are available.
- [x] Verify model compatibility with repository contracts.
- [x] Pass all Product integration tests.
- [x] Pass all Notification integration tests.
- [x] Verify document limit enforcement.
- [x] Verify concurrent document operations.
- [x] Verify notification deduplication.
- [x] Verify all required database indexes.
- [x] Run all repository unit tests.
- [x] Run the complete integration suite.
- [x] Update the actual test results.

### After Issues 2.1 and 2.2 Are Merged

- [x] Integrate the merged implementations.
- [x] Resolve merge conflicts.
- [x] Preserve existing Subscription Repository tests.
- [x] Pass all 49 Subscription unit tests.
- [x] Pass all 13 Subscription integration tests.
- [x] Verify scheduler query behavior.
- [x] Verify integration with User Repository.
- [x] Pass the full backend regression suite.
- [x] Complete the local merge commit.
- [ ] Verify all 14 Subscription Repository methods in final review.
- [ ] Review the final diff against develop.

### After Issue 3.3 - Product Service

Downstream verification:

- [ ] Verify compatibility with Product Repository return values.
- [ ] Verify document limit handling.
- [ ] Verify removed document metadata is available to the service.
- [ ] Run the Product Service test suite when available.
- [ ] Run repository regression tests.

File storage and service authorization tests belong
to the Product Service implementation.

### After Issue 3.4 - Notification Service

Downstream verification:

- [ ] Verify duplicate notification handling.
- [ ] Verify ownership-scoped deletion.
- [ ] Verify emailSent update behavior.
- [ ] Run the Notification Service test suite when available.
- [ ] Run repository regression tests.

Email delivery and email failure handling belong
to the Notification Service implementation.

### After Issue 4.1 - Scheduler

Downstream verification:

- [ ] Verify compatibility with scheduler query methods.
- [ ] Verify billing and offer date boundaries.
- [ ] Verify warranty expiration queries.
- [ ] Verify notification deduplication.
- [ ] Run the Scheduler test suite when available.
- [ ] Run repository regression tests.

Scheduler execution and business transitions are
outside the scope of Issue 2.3.

## 8. Technical Decisions and Known Limitations

### Atomic Document Limit

Document addition uses a single conditional
database update.

The document count condition and array update
are performed as part of the same MongoDB operation.

The maximum document count is currently defined
in both the Product model and repository.

Any future change to this limit must keep
both definitions consistent.

### Document Removal

Document removal uses two database operations:

1. Read the document metadata.
2. Conditionally remove the document using its ID.

The removal operation itself is atomic, but the
complete read-and-remove sequence is not a transaction.

The implementation assumes document IDs are unique
and document metadata is not modified concurrently.

Concurrent removal of the same document produced
only one successful result in integration testing.

Concurrent removal of different documents also
passed integration testing.

### Product Update Fields

Only explicitly allowed own properties are
passed to MongoDB.

Unsupported fields and inherited properties
are ignored.

An empty update may still modify updatedAt
due to Mongoose timestamp behavior.

No additional business rule was introduced
for empty updates.

### Notification Deduplication

Duplicate prevention relies on the unique sparse
dedupKey database index.

Only duplicate-key errors identified as dedupKey
conflicts are converted to null.

Other database and validation errors are propagated.

Concurrent creation with the same dedupKey
was verified against actual MongoDB.

### Notification TTL

The seven-day TTL index is verified by
repository integration tests.

Actual background deletion of expired notifications
was also verified by model integration tests.

MongoDB TTL deletion is asynchronous and does not
guarantee immediate removal at the exact expiration time.

No additional expiration filter is implemented.

### Concurrency Tests

Concurrency tests execute parallel database
operations using Promise.all.

They verify the expected outcomes for the tested
scenarios but do not prove correctness for every
possible execution order.

### Index Tests

Index tests verify index existence, field order
and required options.

They are not query performance benchmarks and do
not guarantee that MongoDB selects a specific index.

## 9. Final Acceptance Checklist

### Completed

- [x] Implement all 18 repository methods.
- [x] Preserve existing Subscription Repository functionality in regression tests.
- [x] Write all 118 Issue 2.3 tests.
- [x] Pass all 118 Issue 2.3 tests.
- [x] Pass all 102 repository unit tests.
- [x] Pass all 62 repository integration tests.
- [x] Achieve 100% line, branch and function coverage for all three repositories.
- [x] Integrate Issue 1.2.
- [x] Integrate Issue 2.1.
- [x] Integrate Issue 2.2.
- [x] Resolve merge conflicts.
- [x] Pass all 248 backend unit tests.
- [x] Pass all 133 backend integration tests.
- [x] Verify concurrent database operations.
- [x] Verify required database indexes.
- [x] Verify actual notification TTL deletion through model integration tests.
- [x] Perform repository implementation self-review.
- [x] Complete local merge with develop.
- [x] Update this document with final test results.

### Pending

- [ ] Review final Git diff against develop.
- [ ] Verify all required repository methods against the specification.
- [ ] Verify that no unrelated files were modified.
- [ ] Commit approved documentation changes.
- [ ] Push the feature branch.
- [ ] Open Pull Request.
- [ ] Complete Code Review and obtain team approval.
- [ ] Merge Issue 2.3 into develop.

## 10. Conclusion

All 18 repository methods required by Issue 2.3
have been implemented.

All 118 tests introduced by Issue 2.3 passed.

The full executed backend regression suite passed
381 out of 381 tests, with no failures or skipped tests.

All three repository source files achieved
100% line, branch and function coverage.

All required dependencies have been integrated.

No known blockers remain within the tested
repository scope.

The issue is ready for final Git diff review
and Pull Request preparation.

Downstream service and scheduler integration
verification remains outside the scope of Issue 2.3.

Repository tests do not replace service-level
or full-system acceptance tests.