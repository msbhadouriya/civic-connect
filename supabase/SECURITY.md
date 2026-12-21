# Civic Connect database security

Step 02.6 applies to the linked MINOR PROJECT database. The audit found RLS enabled on all 11 application tables, own-profile access and three avatar policies already in place, and complaint data closed to browser roles. The application schema had no exposed views. The existing hosted defaults can grant broad privileges on newly created public objects, so the migration explicitly restricts execution of every new RPC. The `civic_private` schema is outside the configured API schemas `public` and `graphql_public`.

## Identity and access

The database resolves the caller through `auth.uid()`, checks the corresponding Auth user's email confirmation and ban status, and reads the canonical role and account status from `profiles`. Signup metadata and request-provided owner IDs carry no authority. Active citizens can perform the operations below. Verified suspended and disabled accounts retain permitted reads of their own information and the published projection. They cannot mutate the profile, avatars, notifications, feedback, supports or complaint status. Unverified and currently banned identities cannot use those reads or operations.

The authenticated database role is shared by application identities. A profile with the Admin role gains no administrative browser permissions. The private admin predicate verifies active, confirmed Admin status when a trusted context carries the verified actor's subject. A bare service-role request does not carry an end-user identity. The service role bypasses RLS and its credentials belong exclusively in trusted backend infrastructure.

| Application table | Authenticated access after identity checks |
| --- | --- |
| profiles | Own row; existing update grant covers approved personal fields. Role, account status, owner, timestamps, avatar path and generated spatial fields are protected from direct edits. |
| complaint_categories | Active reference rows and approved display fields. |
| jurisdictions | Active rows with verified boundaries; name and administrative hierarchy fields only. |
| departments | Active rows and approved department reference fields. |
| complaints | Own rows and citizen-facing complaint fields, including the owner's own reported address and coordinates. Internal verification, duplicate, public moderation and cycle metadata are protected. |
| complaint_media | Metadata for the caller's initial and additional evidence on their own complaints; no bucket or object paths or internal evidence. |
| complaint_status_history | Own complaint transitions and timestamps; no actor IDs or remarks. |
| notifications | Own notification content and read state; changes go through the read RPC. |
| feedback | Own ratings, comments, reopening details and timestamps; changes go through RPCs. |
| complaint_supports | Own support records; changes go through the support RPC. |
| ai_analysis_logs | Trusted contexts only. |

Browser queries on column-restricted tables must select the permitted columns explicitly. Anonymous role grants no access to the 11 tables or to the new RPCs. The migration creates no public views. Existing Storage bucket policies continue to scope avatars by owner and active account. The avatar reference RPC and deletion helper also check verified identity. Initial, additional and resolution complaint evidence remains private, with no citizen upload or download path in this phase.

| Function surface | Direct execution |
| --- | --- |
| `civic_public_issues`, `civic_public_nearby_issues` | Authenticated database role with a verified, unbanned identity. |
| `civic_mark_notifications_read`, `civic_submit_feedback`, `civic_set_complaint_support`, `civic_reopen_complaint` | Authenticated database role with a verified, active Citizen profile. Each checks its resource scope. |
| `civic_transition_complaint` and Step 02.5 internal spatial functions | Service role. The future backend owns end-user authorization and must bind the operation to the authenticated actor. |
| `civic_private.verified_uid` and `civic_private.owns_complaint` | Authenticated database role for RLS evaluation. No REST route in the API schema. |
| `civic_private.is_active_admin` | Service role in trusted SQL context with actor identity. No REST route. |
| Active-citizen guard, complaint lock and cycle trigger | Internal execution only. |

## Published reports and geospatial access

A report becomes eligible only when it is explicitly public, verified, has a separately reviewed public summary, and has an active status of submitted, pending, in progress or reopened. Keep summaries free of personal data. Use a separately reviewed approximate coordinate pair, at up to two decimal places, only when suitable for publication. A report without that pair can appear in the list and is omitted from nearby queries. If disclosure is inappropriate, withhold the pair or keep the entire report private.

The list and nearby RPCs expose report ID, category ID, status, approved summary, approximate coordinates, UTC reporting date and aggregate support count. The nearby predicate and ordering use only the indexed public point. Neither returns distances, raw coordinates, private addresses, citizen content, evidence paths, or ownership. The list orders by reporting timestamp descending and ID for stable pagination. The nearby results order by distance to the public point and ID. Both cap pages at 100 rows and offsets at 10,000. Nearby search caps radius at 10 km. Apply application-level rate limits before public rollout. The Step 02.5 distance, exact-location search, duplicate and jurisdiction functions remain service-role only.

## Backend integration contract

| Operation | Authorization and expected behavior |
| --- | --- |
| Complaint list and detail | Use the verified caller's session with the approved columns. Include status history and evidence metadata through their own scoped reads. |
| Complaint creation | `civic_create_complaint` is directly callable by the authenticated role. It independently verifies the citizen, locks current eligibility, validates input and category, applies the database quota, and creates the private initial record with atomic history and idempotency. Direct table inserts remain denied. See [complaint management](../server/COMPLAINTS.md). |
| Evidence upload, read and deletion | Future trusted endpoint must verify ownership or assigned operational authority and account status, validate file and path, and use short-lived signed access where necessary. Resolution evidence remains controlled by trusted workflows. |
| Published list and map | Use `civic_public_issues` and `civic_public_nearby_issues` under the citizen session. Trusted moderation must explicitly approve visibility, summary and the independent coarse location. |
| Support | `civic_set_complaint_support` derives citizen identity from the session, enforces public eligibility when adding, and makes repeated addition or removal safe. Uniqueness preserves one support per citizen and report. |
| Notification read state | `civic_mark_notifications_read` marks one or all unread notifications for the current active citizen. The result is the count changed. Creation and message edits remain trusted. |
| Resolution feedback | `civic_submit_feedback` checks active ownership, resolved state, rating and comment limits. A unique constraint allows one submission per resolution cycle. Legacy feedback is retained with an unknown cycle. |
| Reopening | `civic_reopen_complaint` validates a 5–1,000 character reason, locks the owned report, checks resolved status and verification eligibility, and inserts or augments that cycle's feedback before transitioning. Existing triggers append history. Duplicate and concurrent requests cannot create two reopenings for one resolution. |
| Lifecycle and resolution | Trusted backend must verify actor authority and assignment before calling `civic_transition_complaint`. It compares the expected state and performs a single guarded update. Existing triggers enforce legal transitions and append history in the same transaction. |
| Duplicate, verification and routing | Use the trusted internal functions and explicitly authorize each case. Keep internal results, exact points and AI logs off citizen endpoints. |
| Administration | Verify the end-user session and canonical active Admin role server-side before any operation. Apply operation-specific authorization and least privilege. No Admin workflow is active. |

Existing complaint status history records database lifecycle changes. A future backend should record actor, action, target, timestamp, outcome and request correlation for administrative, role and account status changes, evidence access, department or jurisdiction assignment, duplicate classification and resolution decisions. Exclude credentials, tokens, signed URLs and unnecessary personal data. The current trusted transition call leaves actor attribution to the caller context and future backend audit integration.

Allow citizen complaint creation input only for description, title, category, coordinates, address and landmark. The guarded RPC controls complaint number, timestamps, priority, verification, routing, publication, owner and initial status. Evidence belongs to a future scoped operation. Storage and Postgres use separate transactions, so use idempotent keys and cleanup for incomplete uploads. For duplicate processing, jurisdiction identification, department routing and AI analysis, validate the trusted actor's authority and case scope before reading exact points or updating protected fields. Record validated assignments and analysis through trusted operations. Return an unavailable or unassigned result when approved references are missing.

## Verification boundaries

`supabase/tests/security_smoke.sql` exercises database roles with synthetic subjects inside a rollback-only subtransaction and verifies that fixtures were removed. Run it only against the authorized linked project. The hosted anonymous API check uses only the publishable key. Browser regression uses intercepted Auth and Storage responses and exercises the existing local complaint workflow. No frontend complaint route calls the new database interfaces.

Migration `20261207000100` appeared in linked migration history after application. The security, schema, Auth, Storage and PostGIS SQL suites passed on MINOR PROJECT. The live anonymous API denied reads against profiles, complaints and AI logs, and denied the publication, nearby and notification RPCs. Generated types passed TypeScript and the production build.

Positive and cross-account live authenticated REST and Storage testing still require two authorized verified test accounts. Before rollout, test both with real sessions, confirm a restricted-account case and bans, and run parallel reopening and support requests using disposable test cases. Review publication approvals and apply rate limits. Ownership and RLS tests do not replace those live checks.

References. [Supabase row level security](https://supabase.com/docs/guides/database/postgres/row-level-security), [Supabase column privileges](https://supabase.com/docs/guides/database/postgres/column-level-security).
AI receipt writes require a separately authorized private execution identity. The owner-only capability has no grant to anonymous, authenticated or generic service roles. See [AI data management](../server/AI_DATA_MANAGEMENT.md).
