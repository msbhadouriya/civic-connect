# Department routing | Step 03.6

**Partially implemented — trusted routing execution approval required.** The citizen read APIs and guarded routing database foundation are in place. The assignment function is database-owner only, stays disabled on MINOR PROJECT, and has no application entry point. Future runtime assignment requires an independently approved trusted executor. The evidence credential is reserved for the existing evidence adapter. No government forwarding is configured.

## Citizen API

All endpoints require a verified Citizen. Restricted Citizens retain permitted reads. Routing assessment and history are scoped to the complaint's owner and return the same 404 for absent and unowned cases. All routes use the existing request client, global limiter, and a shared routing quota of 30 calls per Citizen per minute. Database timeouts or outages return 503. Responses include the existing request ID and contain no mapping IDs, provenance, official contact details, actor context, credentials, or coordinates.

| Endpoint | Contract |
| --- | --- |
| `GET /api/v1/departments` | Optional `jurisdictionId` and `categoryId`, both UUIDs. Returns approved active departments in verified active jurisdictions, ordered by name and ID. Category filtering requires an approved active mapping. Response includes `items` with `id`, `name`, `jurisdictionId`, plus `count`, `limit` and `offset`. Empty results return HTTP 200. |
| `GET /api/v1/complaints/:id/routing` | Returns `complaintId`, `routingState`, `reason`, a permitted department projection or null, and `externalSubmission: false`. Rejects extra parameters. Evaluates current references without writing an event. |
| `GET /api/v1/complaints/:id/routing-history` | Returns a bounded, chronologically ordered `items` list with event ID, state, reason and creation time, plus `complaintId`, `count`, `limit` and `offset`. Empty history returns HTTP 200. |

The paginated reads default to 50 results, cap at 100, and accept offsets up to 5,000. A live request without a session returns 401. There is no assignment route.

## Decision and assignment

The decision engine preserves existing department assignments. It returns `ALREADY_ASSIGNED` and flags existing references for review when they are no longer eligible. For new assignments it accepts submitted, pending or reopened cases with a nonrejected verification status and active category. It reuses the existing boundary-inclusive PostGIS jurisdiction function. Missing or unmatched jurisdiction falls back to `PENDING_JURISDICTION`; overlap yields `AMBIGUOUS_JURISDICTION`. An existing incompatible jurisdiction remains unchanged. A verified jurisdiction with no approved mapping yields `PENDING_MAPPING`. Mappings with no eligible approved department yield `DEPARTMENT_INELIGIBLE`. Multiple eligible mappings yield `AMBIGUOUS_MAPPING`. A unique verified mapping returns `ROUTING_DISABLED` until activation and `ELIGIBLE` once enabled.

Migration `20261207000500` adds department approval provenance and three RLS-enabled private tables for mappings, activation and audit events. Records need explicit timestamped provenance. Composite foreign keys ensure correct department/jurisdiction pairs. Private tables have no browser or service-role grants. Three narrow authenticated read RPCs validate the caller and preserve existing RLS. The assignment function accepts only a complaint UUID and requires the database-owner boundary. Neither browser nor service roles can execute it. No new credential is loaded.

Assignment and audit are atomic. Under READ COMMITTED, the function locks activation and reference relations in share mode, then locks the case row and recomputes the decision. Reference locks prevent concurrently inserted mappings or boundaries from changing the decision mid-transaction. They temporarily block reference writes, so reference maintenance must be kept separate from any future enabled production workload. The function leaves lifecycle status and existing status history intact. It snapshots the approved mapping, department and boundary provenance in private history. Existing assignment retries create no second event. Blocked decisions while enabled are deduplicated by case, state and reason. Disabled invocations and ordinary assessments write no event. An audit write failure rolls back the assignment. The append-only trigger protects ordinary operations; database owners retain schema control.

## Verification and lifecycle handoff

Rollback-only fixtures cover disabled and enabled routing, missing references, directory eligibility, ambiguous mappings, restricted owner history, cross-owner denial, successful assignment, sequential replay, append-only audit and atomic rollback on audit failure. No fixture changes are committed. Independent concurrency requires an isolated database. In two separate sessions on an isolated copy with approved synthetic references, begin both at READ COMMITTED, set lock and statement timeouts, and call `select * from civic_private.assign_department(<same case uuid>)` without committing the first session until the second is waiting. Commit the first, then confirm the second returns `ALREADY_ASSIGNED` and there is one success event. Repeat with the first transaction holding a department, mapping or jurisdiction change and commit deactivation before the assignment completes. Check that a stale assignment never commits. Do not run these races against the hosted project.

Step 03.7 may use routing audit and existing complaint status history as separate signals. Assignment is an internal routing event and does not create a status transition or government receipt. Official reference data, live authenticated verification, independent concurrency, and an approved runtime assignment boundary must be verified before any activation. No lifecycle or forwarding work was started.

All 61 backend tests, nine rollback-only SQL suites, anonymous API probes, type checks and both builds passed. Compiled runtime checks verified health/readiness, authorization, no assignment HTTP route and evidence adapter initialization. The browser smoke verified the public page, mobile viewport and protected report entry. The linked project has zero verified accounts, approved departments, verified boundaries, mappings, complaints or routing events. Automatic routing remains disabled. The empty-directory query plan used a jurisdiction scan and a department index branch that was not executed, with 0.212 ms server execution time. A production performance baseline remains pending.

New files are the routing routes and backend tests, the forward migration and rollback SQL suite, and this document. Updated app wiring, generated schema types, test runners/probes, API/progress docs, and the integration checklist. No earlier migration, evidence adapter, or frontend runtime source changed.
## Trusted runtime follow-up

Step 03.6.1 includes an isolated adapter with explicit activation, a bounded capability probe, a server-generated operation ID and an allowlisted result. A trusted transport must bind the case UUID to the fixed private assignment operation. The database retains its per-complaint assignment lock and unique audit event.

Step 03.6.2 remains pending. The preferred identity is a dedicated PostgreSQL login with TLS certificate and hostname verification, usage only on the required private schema, and execution limited to the approved assignment entry point and a read-only capability probe. The connection must have no table privileges, inherited broad roles, generic SQL entry point, credential output or browser exposure. A reviewer must verify the exact privileges and denied operations before enabling any runtime call. The evidence credential is reserved for evidence operations.

See [AI routing assistance](AI_ROUTING_ASSISTANCE.md) for Citizen category confirmation and the existing deterministic routing contract.
