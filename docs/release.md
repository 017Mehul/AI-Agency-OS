# Draft-only release gate

The default environment never calls the draft model. The deployment owner must
explicitly set `AI_ENABLE_DRAFT_PROVIDER=1` after testing a disposable staging stack.
An authenticated mission owner explicitly requests one synchronous step at a
time; the HTTP endpoint does not accept a machine secret, run a background loop,
or claim work is durably queued. Mandatory QA and the existing human approval
flow remain required. Automation credentials cannot approve or reject on behalf of a user. Scoped machine credentials on other endpoints require an
explicit, valid, future expiry.

## Verify before enabling

1. Run `npm run check && npm test` on Node 20+. The synthetic replay mocks all
   datastore and model responses. No credentials or external calls are needed.
2. Reproduce the schema, seeds, and tenant isolation in a new staging database.
   With two accounts prove tasks and approvals are inaccessible across owners.
3. Verify no endpoint can perform real outreach; review provider data processing
   and retry limits. Configure a deliberate provider budget and retention policy.
4. Define operational ownership, observability and rollback. A durable
   execution queue is still an explicit future requirement if unattended jobs
   are desired; do not enable unattended jobs on this release.
