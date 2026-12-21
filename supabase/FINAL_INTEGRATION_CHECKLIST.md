# Final integration checklist

## Step 05.11 hosted catalogue and acceptance

- [x] Apply the approved category-only migration and verify all 12 active, unique identities and existing read-only Citizen permissions.
- [ ] Owner signs into the existing verified Citizen account and explicitly reviews and submits one private demo report with an approved image and location.
- [ ] Verify that specific hosted report's owner association, evidence finalization, tracking, download, refresh persistence and sign-out protection.

## Phase 1 AI verification

- [x] Save the Gemini key locally and verify the configured model through read-only metadata.
- [x] Confirm the free allowance and verify real Gemini connectivity and application-validated structured image responses within the authorized budget. [Live results](../server/AI_LIVE_VERIFICATION.md)
- [x] Recheck the non-civic fixture with the final authorized attempt. The response passed structured validation.
- [ ] Evaluate positive issue detection using approved non-sensitive, representative fixtures under a separately authorized budget.
- [x] Connect the existing Citizen routes to the complaint, evidence, tracking, geospatial and notifications APIs. Verify manual reporting and partial evidence recovery in an isolated browser fixture.
- [ ] Verify the complete hosted submission and tracking flow with an authorized signed-in Citizen, an approved active category and an authorized evidence fixture.

- [x] Apply the private AI receipt migration and verify grants, ownership and replay with rollback-only fixtures.
- [ ] Configure the server-only Gemini key and a compatible model after provider account and privacy review. Use explicitly authorized non-sensitive or synthetic fixtures for the live probe.
- [ ] Verify the image advisory API with authorized verified Citizens, approved categories and complaint fixtures. Measure latency, quota and real provider output behavior.
- [ ] Approve narrow candidate-evidence and AI receipt identities before live comparison or persistence. Confirm how long approved metadata may be retained and verify independent retries and concurrency.
- [ ] Review the future [frontend AI integration](../server/AI_FRONTEND_INTEGRATION.md) during its separately approved step.

- [x] Apply and verify the additive lifecycle, notifications, citizen actions, and lifecycle replay migrations. Verify with rollback-only SQL and anonymous API checks.
- [ ] Approve a dedicated, least-privilege execution identity per trusted boundary. Demonstrate fixed-operation execution, expected denials, TLS and credential isolation in an approved test environment. Keep hosted automatic routing disabled pending approval.
- [ ] Verify the new tracking, in-app notification, feedback, support and reopening APIs against approved case fixtures and authorized verified accounts. Include cross-account, restricted-state, retry and conflict checks.
- [ ] Benchmark owner timelines, notification list and exact count, support aggregation, routing and spatial lookups on representative isolated data. Review index usage and query plans before production adoption.

See the [Step 03.10 integration handoff](../server/BACKEND_INTEGRATION.md).

- [ ] Supply verified jurisdiction boundaries, approved department records, and approved category mappings. Verify read-only routing, cross-account denial and fallback behavior with authorized verified accounts.
- [ ] Review and separately authorize narrowly scoped runtime assignment. Verify independent assignment and reference-change races in an isolated database and obtain explicit approval before activating hosted automatic routing. See the [routing handoff](../server/ROUTING.md#verification-and-lifecycle-handoff).

- [ ] Verify authenticated geospatial requests with two authorized Citizen accounts and approved fixtures. Test cross-account rejection, approved coarse results, missing boundaries and official matches.
- [ ] Obtain and verify official jurisdiction boundaries and metadata, review overlap and scope, and test representative performance before enabling routing. Use the [Step 03.6 handoff](../server/GEOSPATIAL.md#verification-and-handoff).

Step 03.4 — **IMPLEMENTED — STORAGE CONNECTIVITY VERIFIED — LIVE AUTHENTICATED EVIDENCE TESTING DEFERRED.**

- [ ] Prepare approved complaint fixtures and authorized verified test accounts before live evidence testing.
- [ ] Run independent evidence concurrency tests in an isolated database before enabling real evidence-dependent flows.

- [x] Configure the dedicated `civic_connect_evidence` key in the ignored backend environment. The read-only probe passed for both approved evidence buckets, the restarted API reported `evidenceStorage: verified`, and health and readiness both returned HTTP 200.
- [ ] Verify live authenticated evidence upload and download with authorized verified accounts and approved fixtures. The linked project had zero verified accounts and zero active categories during Step 03.4.2.

- [ ] Configure the approved [server-only evidence adapter](../server/EVIDENCE_ADAPTER.md) through the backend environment, run the read-only bucket probe, then test with two verified Citizens and isolated approved complaint fixtures. Check upload, exact retry, key conflict, quotas, own download, cross-account and cross-complaint denial, status preservation, and behavior under lost Storage/finalization responses.
- [ ] Use two independent isolated sessions to test same-key and quota races, concurrent restriction or status changes, safe re-inspection, and no unauthorized cleanup. Keep live uploads and client adoption gated until the [evidence contract](../server/EVIDENCE.md) and [recovery procedure](../server/EVIDENCE_RECOVERY.md) pass.

- [ ] With two authorized verified Citizens and approved active categories in a safe environment, verify complaint create (201), replay (200), changed-payload conflict (409), list pagination, own detail (200), cross-account detail (404), category retrieval, and account restriction. Verify private, unrouted and unverified defaults with exactly one initial history entry. Repeat direct RPC authorization and quotas for the same identities.
- [ ] Run the [isolated complaint concurrency procedure](tests/COMPLAINT_CONCURRENCY.md) with independent sessions before enabling real complaint submission. Preserve a stable idempotency key across client retries.

- [ ] Authenticate two authorized verified accounts and call `GET /api/v1/auth/me` using each access token. Confirm the minimal own context, no-store header, request ID, expected role and account status, and no credential or metadata fields.
- [ ] Alternate and overlap authorized requests from both accounts with anonymous requests. Verify identities never cross, anonymous requests return 401, invalid or expired sessions are rejected, and restricted verified accounts retain only permitted reads. Validate logout and revoked sessions against the actual hosted behavior.

Use two explicitly authorized verified accounts and an isolated environment for committed fixtures. Keep email confirmation enabled. Use each user's own token and the publishable key for citizen requests. Capture HTTP status, application error code, resource assertions and redacted identifiers.

- [ ] Verify registration email, confirmation, recovery and session refresh across a browser restart. Verify Google sign-in only after separate configuration approval.
- [ ] Confirm Citizen A and Citizen B each see their own profile, preferred coordinates and notifications. Verify A cannot read or modify B's fields, role, account status or notification recipient.
- [ ] Confirm A can read permitted fields on A's complaint, media metadata, history, feedback and support. Confirm B cannot access those private rows or fields, even with the IDs. Repeat with roles reversed.
- [ ] Verify actual avatar upload, private preview, replacement, refresh and removal for each citizen. Verify B cannot read, sign, replace or delete A's object. Current-reference deletion must fail. Verify actual direct evidence writes and existing-object reads are denied to browser identities until the trusted evidence flow exists.
- [ ] Test anonymous requests against a known existing private test object, and verify direct upload denial in the isolated environment. Test content sniffing, maximum size, signed URL expiry and path isolation in the future backend.
- [ ] Exercise notification single/bulk reads, duplicate feedback, support add/remove and reopen. Confirm stable authorization failures, absence of unauthorized data, and current state reported on retries. Repeat from a restricted and an unverified identity.
- [ ] Publish a reviewed fixture and confirm only the coarse projection is visible. Vary radius and position around both coarse and exact locations, and check sorting and result membership remain independent of the private point.
- [ ] With two independent DB connections and committed isolated fixtures, use a start barrier and bounded lock/statement timeouts. Race reopen vs reopen, reopen vs trusted lifecycle change, same-user support adds, different-user adds, add vs remove, and avatar compare-and-set vs reference/cleanup checks. Expect one reopening transition, no duplicate cycle or support rows, accurate counts and no unauthorized avatar removal. Check rollback on an injected failure and review deadlock/error logs.
- [ ] Repeat the applicable parallel reopening and support cases over authenticated REST with Citizen A and B. Confirm exact table and history outcomes after each race and repeat request.
- [ ] Check real reporting and upload integration only after the trusted backend is authorized and implemented. Verify duplicate and routing behaviors remain unassigned until approved mappings and verified boundaries exist.
- [ ] Recheck migration history and generated types, compare pre/post data counts and remove only identified isolated fixtures. Record results before enabling real complaint or administrative operations.
