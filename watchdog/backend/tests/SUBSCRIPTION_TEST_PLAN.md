# Issue 2.2 - Subscription Repository Test Plan

## Current evidence

- [x] All 37 repository unit tests passed on Node.js 22.15.0.
- [x] Repository line, branch and function coverage: 100%.
- [x] Repository self-review completed.
- [x] All 6 repository integration tests passed against actual Issue 1.1 models and local MongoDB.
- [x] Feature branch synchronized with develop, including Issue 1.2.
- [x] Post-merge regression tests passed.
- [ ] Team review and PR approval.

## Post-merge test results

| Test suite | Passed | Failed |
|---|---:|---:|
| Subscription repository unit tests | 37 | 0 |
| Model unit tests | 86 | 0 |
| Subscription repository integration tests | 6 | 0 |
| Model integration tests | 25 | 0 |
| Seed integration tests | 7 | 0 |
| Total | 161 | 0 |

No tests were skipped. No repository implementation changes were required following the merge.

## Prerequisites

- Node.js 22.
- Existing project dependencies installed.
- Local MongoDB instance.
- Issue 1.1 User and Subscription models available.
- Feature branch synchronized with develop.

No service or scheduler implementation is required for repository integration tests.

## Running the tests

Run from the backend directory using PowerShell.

### Repository unit tests

```powershell
node --test --experimental-test-coverage tests/unit/repositories/subscription.repository.test.js
```

Expected: 37 passed, 0 failed, 100% repository coverage.

### Repository integration tests

```powershell
$env:WATCHDOG_TEST_MONGO_URI = "mongodb://127.0.0.1:27017"
node --test tests/integration/repositories/subscription.repository.test.js
```

Expected: 6 passed, 0 failed.

### Full regression suite

```powershell
node --test --experimental-test-coverage "tests/unit/**/*.test.js"
node --test "tests/integration/**/*.test.js"
```

Recorded results for Issue 2.2 after merging Issue 1.2:

- Unit tests: 123 passed.
- Integration tests: 38 passed.

Test counts may increase as additional issues are merged.

The notification TTL integration test may take several minutes.

## Database safety

- Use a local MongoDB instance.
- Never use production database credentials.
- Repository integration tests require an explicit local MongoDB URI.
- Tests generate unique temporary database names.
- Cleanup is restricted to the corresponding test database.

## Integration acceptance checklist

- [x] Subscription creation, persistence, validation and populated user fields.
- [x] Missing subscription handling.
- [x] Owned and accepted subscription filtering, same-element matching and sorting.
- [x] Subscription updates, validation and deletion.
- [x] Participant addition, update and removal.
- [x] Pending invitation linking across multiple subscriptions without automatic acceptance.
- [x] Payment reset while preserving invitation status and billing date.
- [x] Regression testing against the updated develop branch.

## Remaining review items

- [ ] Team approval of identifier precedence, missing identifiers, empty updates and missing participant removal behavior.
- [ ] Independent verification of all Issue 1.1 schema indexes and TTL requirements as part of Wave 1 acceptance.
- [ ] Service-level authorization and duplicate participant prevention.
- [ ] End-to-end verification when the relevant service and API layers are implemented.

The repository tests do not replace service-level or full-system acceptance tests.

## Conclusion

Issue 2.2 implementation and its planned automated repository tests are complete.

All 161 available unit and integration tests executed on the updated feature branch passed successfully.

The issue is ready for team review. Merge and closure remain subject to team approval.