# Complaint management | Step 03.3

The Express complaint module uses Step 03.2 verified identity and the request-scoped Supabase SDK. Active Citizens can create; verified restricted Citizens retain reads allowed by RLS. Admin status grants no bypass. No frontend integration or mock service changes were made.

## Write boundary

Migration `20261207000200_civic_complaint_management.sql` adds `public.civic_create_complaint` and three private metadata columns on the existing complaint table. There are still 11 application tables. The function uses the existing trusted `postgres` owner and an empty search path. Its only API execution grant is to `authenticated`. **It is callable directly through Supabase RPC** with a citizen session. Anonymous and service-role execution grants are absent. Direct INSERT, UPDATE and DELETE permissions and existing RLS policies were preserved. No service credential was introduced.

The database derives the verified, unbanned identity, locks the active Citizen profile, normalizes data, verifies the idempotency key and canonical payload, then checks the new-submission limit and locks the active category for a new write. The profile lock serializes creation with account-status changes; the category lock serializes a new write with category deactivation. Retried receipts require an active account; a category deactivated after valid creation does not prevent replay of the existing receipt. The existing UUID and sequence defaults assign IDs and the reference. The existing INSERT trigger adds exactly one initial history entry and both writes succeed or fail together. PostgreSQL sequences can leave gaps on rollback. The rollback SQL suite uses the real sequence and leaves no fixture rows.

Idempotency is scoped to citizen and creation operation. The table stores only SHA-256 key and normalized request hashes and a creation-window timestamp. A partial unique index protects the key, and a partial timestamp index supports the rolling quota. Keys cannot be reused while the associated case exists. There is no automatic retention job. A replay returns the original submission receipt, including the initial submitted status, even if its current lifecycle has advanced. The detail endpoint returns the current status. Idempotency does not classify similar real-world reports.

Express validates the strict body schema, distinguishes invalid input from unsupported media, bounds payload size and query pagination, and provides safe response codes. The database independently enforces every creation invariant, including 10 new cases per citizen per rolling 10 minutes, even when Express is bypassed. Express adds its global pre-authentication quota and a configurable per-citizen failed-attempt quota. Successful creations and replays are not charged to the failed-attempt quota. Concurrent requests can temporarily occupy quota until their responses complete.

## Read and integration boundary

The raw owner column is not readable by citizens, so the SDK queries use owner-scoped RLS with explicit approved columns. A request accepts no owner override and a case ID is never treated as proof of access. Category metadata arrives only through the same request-scoped client. Case details omit moderation, AI, idempotency and Storage data. Optional department and jurisdiction IDs are real nullable references; the API assigns neither.

For future frontend work, send an authorized session Bearer and a stable client-generated Idempotency-Key. Preserve the same key and validated payload across transport retries. Treat the returned UUID as the private complaint identity and the CC reference as a display label. Neither receipt nor initial submitted state indicates government acceptance.

Step 03.4 evidence must use this complaint UUID with a verified active Citizen, scoped owner lookup and an atomic database guard for attaching metadata. Validate file bytes, type, size and path in a trusted evidence flow. The private evidence buckets remain closed to ordinary browser uploads. No file paths, signed URLs, or metadata are accepted by complaint creation. Define a separate evidence idempotency key and compensate incomplete Storage writes safely, since Storage and database writes are separate transactions.

## Verification and performance

- **PASS — AUTOMATED TEST.** 32 tests passed, including nine new complaint tests. Simulated SDK responses cover authorization, body allowlists, idempotency mapping, filters, owner-scoped retrieval, category ordering, and both quota layers at their applicable test level.
- **PASS — ROLLBACK-ONLY SQL.** The dedicated suite passed independently and in the full six-suite sequence. It verified the authentic database role grants, private defaults, sequence-backed identifiers, idempotency replay and conflict, cross-citizen isolation, quota enforcement, and rollback when the history insert failed. No records remained.
- **PASS — LIVE LOCAL API / LIVE ANONYMOUS API.** The compiled routes rejected anonymous and invalid credentials. The new RPC returned anonymous HTTP 401 with SQLSTATE 42501. No authenticated hosted creation was attempted.
- **PASS — STATIC VALIDATION / COMPILED RUNTIME / SIMULATED BROWSER.** Backend and frontend type checks and builds passed, generated schema types were refreshed and match, compiled requests and shutdown passed, and the existing browser workflow passed with simulated Auth and Storage.
- The owner/date and status indexes already existed. Empty remote owner-list and filtered title-search plans used sequential scans plus deterministic sorts and returned zero rows. Their observed server execution times were 0.152 ms and 0.156 ms. Those plans do not establish production-scale performance. Only idempotency and quota indexes were added.
- **BLOCKED — independent database races.** Docker could not reach a daemon, and no isolated PostgreSQL instance was available. Shared committed test fixtures are disallowed on the hosted database. Use the [isolated concurrency procedure](../supabase/tests/COMPLAINT_CONCURRENCY.md).
- **DEFERRED — live authenticated verification.** The hosted project has zero Auth users and zero approved categories. Complete the [integration checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md) before connecting frontend reporting.

Run `npm.cmd run test:server` from the repository root. Run the rollback suites on the authorized linked project with `./supabase/tests/run-regression.ps1 -RunLinked`. See [API.md](API.md) for the wire contract.
