# Civic Connect database validation

**Step 02.7 assessment — Conditionally ready for Step 03 backend development.** The linked MINOR PROJECT (`kvkucyelmhucimsklnrl`) passed core integrity, rollback-only SQL regression, hosted anonymous REST, simulated browser and build checks on 7 December 2026. There was no confirmed defect requiring a corrective migration. Live authenticated acceptance and real parallel requests remain open. No application or frontend integration was changed.

## Migration and configuration

The linked CLI reported identical local and remote versions `20261206000100`, `20261206000200`, `20261206000300`, `20261206000400` and `20261207000100`. The push dry run reported zero pending migrations. All five migration files were left untouched. Freshly generated public-schema TypeScript matched `src/lib/database.types.ts` after line-ending normalization. Catalog inspection and generated types gave no indication of application-schema drift. Full historical SQL byte identity and an isolated database replay or schema diff were not independently verified.

The starting database size was 20,854,451 bytes. The read-only session reported `statement_timeout = 2min` and `max_connections = 60`. These are database settings, not hosting plan quotas. Storage settings were read by SQL. PostGIS is 3.3.7 in `extensions`, with SRID 4326 for private complaint and profile geography, public coarse geography and jurisdiction MultiPolygons. The Git metadata is absent in this checkout. The ignore rules cover local environment files and preserve the placeholders file. The browser SDK accepts the publishable key for the linked URL. Scans found no matching privileged key or credential-bearing database URL in scanned source and the build output. Git history and tracking status could not be verified here.

## Catalog audit

Reviewed columns, defaults, nullability, indexes, foreign keys, triggers, scoped grants and RLS for all 11 tables. Each has a UUID primary key and enabled RLS. Foreign keys in this application schema use delete restrictions and default update behavior; records with dependent complaint history cannot be removed through ordinary referential deletes.

| Table | Integrity and authorization observed | Heap / indexes, bytes |
| --- | --- | ---: |
| profiles | Auth user FK, profile trigger, canonical role and status, owned avatar path and coordinate pair checks. Own-profile reads and permitted active-account updates. | 0 / 16,384 |
| complaint_categories | Unique slug with format check. Active reference reads. | 8,192 / 32,768 |
| jurisdictions | Parent FK, no direct self-parent, verified geometry requires provenance. Active verified reference reads, boundary GiST. | 8,192 / 40,960 |
| departments | Department code unique within its jurisdiction; composite relationship for assignment. Approved active department fields. | 8,192 / 49,152 |
| complaints | Owner, category, jurisdiction, department/jurisdiction and duplicate foreign keys. Unique case number; coordinate and cycle checks; ownership and transition triggers. Owner-scoped columns, private and coarse spatial indexes. | 0 / 172,032 |
| complaint_media | Complaint and uploader FKs, media type, evidence type and size checks. Own citizen evidence metadata only. | 8,192 / 32,768 |
| complaint_status_history | Complaint and actor FKs, status change check and history preservation. Owner-visible transition timeline. | 8,192 / 32,768 |
| notifications | Recipient and complaint FKs; read flag and timestamp agree. Own reads and guarded updates. | 8,192 / 49,152 |
| feedback | Complaint/owner FK, rating and reopening checks. One feedback per non-null resolution cycle. Own reads and controlled writes. | 8,192 / 49,152 |
| complaint_supports | Complaint and citizen FKs, unique complaint/citizen pair. Own reads and idempotent requested state. | 8,192 / 49,152 |
| ai_analysis_logs | Complaint and detected-category FKs, confidence and processing checks. Trusted access only. | 0 / 16,384 |

Catalog queries confirmed no anonymous execution of application RPCs. Reviewed privileged function ownership, empty search paths, and explicit RPC grants. The trusted service context can bypass RLS so the backend must authorize the actor before service-role queries. Citizen APIs use scoped column lists as documented in [SECURITY.md](SECURITY.md).

## Regression evidence

| ID | Environment and expected result | Observed result and limitation | Classification |
| --- | --- | --- | --- |
| MIG-01 | Linked CLI and catalog, versions and pending state agree | Five matching versions, no pending migration, no changes to migration files. | PASS — REMOTE SQL |
| INT-01 | `schema_smoke.sql`, reject invalid references, state, ownership and duplicates | Relationship and lifecycle cases passed. Added missing-category, missing-complaint evidence, duplicate PK/slug and referenced-delete assertions. | PASS — ROLLBACK-ONLY SQL |
| AUTH-01 | `auth_profiles_smoke.sql` and `security_smoke.sql`, isolate principals and reject role/account edits | Own profile, cross-user scope, unknown and missing subject, verified and unverified cases, restricted accounts and future Admin guard passed. SQL simulated request identity. | PASS — ROLLBACK-ONLY SQL |
| STORE-01 | `storage_smoke.sql`, preserve private bucket and avatar rules | Avatar limit 2,097,152 bytes and evidence limits 5,242,880 bytes. JPEG, PNG and WebP allowlists; private buckets; three avatar-only Storage policies; ownership, path, reference and deletion checks passed. | PASS — ROLLBACK-ONLY SQL |
| GEO-01 | `geospatial_smoke.sql`, validate ranges and safe matching | Distance, optional and invalid points, radius, filters, duplicates, verified geometry and point/boundary matching regression passed. | PASS — ROLLBACK-ONLY SQL |
| RLS-01 | `security_smoke.sql`, keep private data and protected writes scoped | Owner complaints and notifications, evidence isolation, private/verified scope, AI denial, cross-account isolation, bulk read, repeated support, feedback per cycle and reopening history passed. Malformed reopening was rejected without changing state. | PASS — ROLLBACK-ONLY SQL |
| API-01 | Hosted REST, publishable key with no session | All 8 protected table reads and all 12 tested RPC requests returned HTTP 401, SQLSTATE 42501. Actual table, RPC and argument names are enumerated in `tests/anonymous-api.mjs`. | PASS — LIVE API |
| API-02 | Hosted Auth settings, email confirmation remains required | HTTP 200, autoconfirm false, Google disabled. Email delivery and account flows remain deferred. | PASS — LIVE API |
| API-03 | Hosted Storage, no unauthenticated signed upload capability | All four valid signed-upload URL requests returned HTTP 400, `AccessDenied`. No file bytes were uploaded. | PASS — LIVE API |
| API-04 | Hosted Storage download and signed read against known existing objects | Random-path download and signed-read requests returned HTTP 400, `NoSuchKey`, with no object or URL returned. With zero objects, existing-object denial was not proved through live Storage. Direct upload was not attempted. | BLOCKED |
| BROW-01 | Local Chromium with simulated Auth/Storage | Public section presence, sign-in, registration and recovery screens, protected-route prompt, dashboard, logout, desktop/tablet/mobile profile, avatar operations and failures, camera, five-step reporting, timeline, reopening, feedback, map category filter and notifications passed. No captured uncaught browser exceptions. Email and authenticated network behavior were simulated. | PASS — SIMULATED BROWSER |
| BUILD-01 | TypeScript, Vite and generated types | Fresh types match; `node node_modules/typescript/bin/tsc --noEmit` and `npm.cmd run build` passed. No configured lint or automated npm test command. | PASS — STATIC VALIDATION |
| CLEAN-01 | Linked read-only pre/post counts and fixture checks | Zero application rows across 11 tables, zero Auth users and zero Storage objects before and after. | PASS — REMOTE SQL |
| CON-01 | Independent sessions with safely committed fixtures | No isolated PostgreSQL/PostGIS stack was available. Docker client could not reach a daemon and WSL was absent. Shared remote fixtures would require committing records outside the approved test scope. Row locks, unique constraints, compare-and-set, rollback and sequential retries were checked, but multi-session races remain unexecuted. | BLOCKED |
| LIVE-01 | Existing verified test accounts for live Auth, REST, RPC and Storage | No test accounts exist in the project. Two-account checklist prepared. | DEFERRED |

The SQL suites ran independently and in deterministic sequence using `./supabase/tests/run-regression.ps1 -RunLinked`. Tests use synthetic fixtures and intentional subtransaction rollback. To repeat the hosted anonymous probes, run `node supabase/tests/anonymous-api.mjs`.

## Execution plans and privacy

Read-only `EXPLAIN ANALYZE` ran the underlying SQL query shapes against the empty database. It did not test HTTP latency or application-scale throughput.

| Query shape | Observed plan | Server execution, ms |
| --- | --- | ---: |
| Owner list ordered by creation time | Sequential scan and sort | 0.143 |
| Case detail by ID | Sequential scan on empty complaints table | 0.112 |
| Status history | Sequential scan and sort | 0.165 |
| Unread notifications | Recipient/read/date B-tree | 0.167 |
| Case feedback | Complaint/citizen B-tree | 0.159 |
| Support count | Bitmap scan on unique complaint/citizen index | 0.144 |
| Published nearby cases | Partial public-point GiST index | 0.273 |
| Private duplicate candidate shape | Category B-tree, distance predicate filter | 0.117 |
| Verified jurisdiction match | Partial boundary GiST index | 0.287 |

The scans returned zero application rows. The support aggregate returned one result with a count of zero. Use `reported_at` when its semantics fit the API because the owner index is ordered by reporting date. Review citizen-first feedback and actor/uploader/detected-category foreign key indexing only after representative plans and write volume are available. No redundant index removal is supported by this sample.

Public-map membership and ordering use reviewed coarse coordinates. Tests place a private point and published point far apart and verify nearby membership follows the published point. Results omit exact coordinates, distance, owner, raw description and evidence paths. Sparse locations, identifying public summaries and external knowledge can still identify a site. Require moderation and rate limiting before public rollout.

## Open items

No critical or blocking high-severity defect was identified within the executed checks. A medium-severity evidence gap remains for live authenticated access, actual object operations and independent transaction races. Storage MIME allowlists do not validate file contents. No corrective migration or data seeding was necessary. The hosted project has no approved categories, departments, verified boundaries or category-to-department mappings. Keep routing and official forwarding disabled. Follow the [backend integration contract](BACKEND_CONTRACT.md) and [final integration checklist](FINAL_INTEGRATION_CHECKLIST.md) before enabling those operations.
