# Issue 2.2 - Subscription Repository Test Plan

## Current evidence

- [x] All 37 repository unit tests passed on Node.js 22.15.0.
- [x] Repository line, branch and function coverage: 100%.
- [x] Repository self-review completed.
- [x] All 6 original repository integration tests passed against actual Issue 1.1 models and local MongoDB.
- [x] Feature branch synchronized with develop, including all Wave 1 issues and Issue 2.1.
- [x] All 3 cross-repository integration tests between Issues 2.1 and 2.2 passed.
- [x] Post-merge regression tests passed.
- [ ] Team review and PR approval.

## Post-merge test results

| Test suite | Passed | Failed |
|---|---:|---:|
| Subscription repository unit tests | 37 | 0 |
| User repository unit tests | 18 | 0 |
| Model unit tests | 86 | 0 |
| Subscription repository integration tests | 6 | 0 |
| Cross-repository integration tests (2.1 + 2.2) | 3 | 0 |
| User repository integration tests | 21 | 0 |
| Model integration tests | 25 | 0 |
| Seed integration tests | 7 | 0 |
| **Total** | **203** | **0** |

- Total unit tests: 141 passed.
- Total integration tests: 62 passed.
- Issue 2.2 dedicated tests: 46 passed.
- Failed tests: 0.
- Skipped tests: 0.

No repository implementation changes were required following the merge.

## Repository coverage

| Metric | Coverage |
|---|---:|
| Line coverage | 100% |
| Branch coverage | 100% |
| Function coverage | 100% |

Coverage refers specifically to subscription.repository.js.

## Prerequisites

- Node.js 22.
- Existing project dependencies installed.
- Local MongoDB instance.
- Issue 1.1 User and Subscription models available.
- Issue 2.1 User Repository available.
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

Expected: 9 passed, 0 failed.

Includes 6 original repository integration tests and 3 cross-repository integration tests.

### Unit and integration regression suites

```powershell
node --test --experimental-test-coverage "tests/unit/**/*.test.js"
node --test "tests/integration/**/*.test.js"
```

Recorded results for Issue 2.2 after synchronizing with develop, including Issue 2.1:

- Unit tests: 141 passed.
- Integration tests: 62 passed.
- Total: 203 passed.
- Failed: 0.
- Skipped: 0.

Test counts may increase as additional issues are merged.

The notification TTL integration test may take several minutes.

Tests located outside the unit and integration directories are not included in these recorded results.

## Database safety

- Use a local MongoDB instance.
- Never use production database credentials.
- Subscription repository integration tests require an explicit local MongoDB URI.
- Tests generate unique temporary database names.
- Cleanup is restricted to the corresponding test database.

## Integration acceptance checklist

### Issue 2.2 and Issue 1.1

- [x] Subscription creation, persistence, validation and populated user fields.
- [x] Missing subscription handling.
- [x] Owned and accepted subscription filtering, same-element matching and sorting.
- [x] Subscription updates, validation and deletion.
- [x] Participant addition, update and removal.
- [x] Pending invitation linking across multiple subscriptions without automatic acceptance.
- [x] Payment reset while preserving invitation status and billing date.

### Issue 2.2 and Issue 2.1

- [x] User creation through UserRepository and subscription creation through SubscriptionRepository.
- [x] Subscription ownership and retrieval using the created user ID.
- [x] Consistent email normalization between repositories.
- [x] Linking pending invitations to a newly created user.
- [x] Preserving pending invitation status until explicitly accepted.
- [x] Subscription visibility after invitation acceptance.
- [x] Preserving subscription membership after changing the user's email.
- [x] Returning updated user email through population.
- [x] Preventing exposure of sensitive user fields through population.

### Regression

- [x] Regression testing against the updated develop branch.
- [x] All 141 unit tests passed.
- [x] All 62 integration tests passed.

## Remaining review items

- [ ] Team approval of identifier precedence, missing identifiers, empty updates and missing participant removal behavior.
- [ ] Independent verification of all Issue 1.1 schema indexes and TTL requirements as part of Wave 1 acceptance.
- [ ] Integration with remaining Wave 2 issues.
- [ ] Service-level authorization and duplicate participant prevention.
- [ ] End-to-end verification when the relevant service and API layers are implemented.

The repository tests do not replace service-level or full-system acceptance tests.

## Conclusion

Issue 2.2 implementation and its planned automated repository tests are complete.

All 46 dedicated tests passed, including integration with Issue 2.1.

All 203 executed unit and integration regression tests passed successfully.

The Subscription Repository maintains 100% line, branch and function coverage.

No known blocking issues were identified within the tested repository scope.

The issue is ready for team review and merge, subject to team approval.