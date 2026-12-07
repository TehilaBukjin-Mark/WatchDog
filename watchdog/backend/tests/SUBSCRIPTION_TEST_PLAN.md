# Issue 2.2 — Subscription repository test plan

## Current evidence
- [x] 37 unit tests passed on Node 22.15.0 (reported local run).
- [x] Repository line, branch and function coverage: 100% in that run.
- [x] Repository self-review.
- [ ] Integration suite executed against actual Issue 1.1 models and MongoDB.
- [ ] Team review of identifier precedence, missing identifiers, empty updates and missing participant removal.

## Prerequisites
- Issue 1.1 User and Subscription models merged or available locally; CommonJS model exports and User reference registered.
- Node 22, npm install (existing project dependencies), Docker or dedicated local MongoDB.
- Sync the feature branch with the approved dependency according to team Git workflow. No service or scheduler implementation is required for repository integration tests.
- Verify fixtures against final schemas: owner representation, required fields, passwordHash validation and enum values. Tests are drafted from the agreed schema, not yet executed against the actual models.

## Run from backend (PowerShell)

```powershell
node --test --experimental-test-coverage tests/unit/repositories/subscription.repository.test.js
```
Expected: 37 passed, 0 failed; repository coverage 100% for current implementation (may change when Issue 2.3 adds methods).

Start a dedicated disposable local MongoDB (use the team-approved image version if different):

```powershell
docker run --rm -d --name watchdog-mongo-test -p 127.0.0.1:27018:27017 mongo:7
$env:WATCHDOG_TEST_MONGO_URI = 'mongodb://127.0.0.1:27018'
node --test tests/integration/repositories/subscription.repository.test.js
```
Expected: 6 integration tests passed, 0 failed. If MongoDB is still starting, wait and rerun. Never use production or development DB credentials. The suite requires an explicit local URI, generates a unique watchdog_test_ database, and drops only that database on teardown. Use a dedicated server regardless.

```powershell
Remove-Item Env:WATCHDOG_TEST_MONGO_URI
docker stop watchdog-mongo-test
```

## Integration acceptance checklist
- [ ] Create persists data; negative price rejected; find populates name/email without passwordHash; missing ID returns null.
- [ ] List returns owned and accepted memberships only, excludes cross-element false matches and sorts ascending.
- [ ] Update persists allowed values; validation failure leaves original value; delete returns true/false.
- [ ] Add preserves existing participants and populates users; update and remove target the intended participant; missing IDs handled.
- [ ] Link normalizes email, updates multiple documents, preserves existing links and invitation status, returns modified document count and is repeatable.
- [ ] Reset clears payment fields only, preserves invitation status and billing date; empty array and missing ID handled.
- [ ] Review schema indexes/TTL separately (no 30-day wait required); concurrency/duplicate participant prevention and authorization remain separate service/system concerns.

## Follow-up record
Date: ___ | Commit: ___ | MongoDB version: ___ | Unit result: ___ | Integration result: ___ | Reviewer: ___

If integration fails, record the actual error and distinguish fixture/schema mismatch from repository defects. Do not weaken assertions just to pass. Open a follow-up issue or update the existing PR as agreed by the team. Do not mark integration complete until executed. Issue 2.2 can be submitted for review with dependency disclosed; merge/closure requires team approval. Exclude unrelated src/server.js changes from commit.
