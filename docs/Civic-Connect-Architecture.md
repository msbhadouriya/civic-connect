# Civic Connect | Architecture and design specification

Group 12 · Academic prototype · Bhopal · 26 December 2026

## 1. Overview & Scope

**Product goal.** Give a person who reports a problem a reliable way to follow it from evidence capture to an explained decision. Give reviewers enough context to distinguish independent reports, record responsibility and communicate outcomes.

Civic Connect implements this pattern for local infrastructure issues. It is an independent academic prototype. A recorded resolution represents an administrator’s decision. It does not certify a physical repair or government action.

### Who uses it

| Persona | Primary task | Boundary |
| --- | --- | --- |
| Visitor | Understand the service and browse the map | No private data or complaint markers |
| Reporter (citizen) | Submit evidence, check progress, give feedback | Own records and eligible published summaries |
| Reviewer (administrator) | Verify, assign, compare and close reports | Active administrator session required |
| Maintainer | Configure services, review failures, apply migrations | Operational access outside the user interface |

### Product boundary

**Included.** Account entry and recovery, camera or file input, optional model assistance, manual correction, location capture, private media, receipt, search, map, support votes, review, notifications, feedback and reopening requests.

**Excluded.** Government affiliation, official dispatch, automatically validated repairs, guaranteed response deadlines, general public evidence access, offline submission and native mobile apps. The homepage gallery is illustrative. It must not be used as a source of operational metrics.

### Proposed success measures

These are acceptance targets for a controlled pilot. No production baseline has been established.

| Measure | Calculation and target |
| --- | --- |
| Submission completion | Confirmed receipts divided by valid authorized attempts, at least 95%. Count retries once. |
| Evidence integrity | Every confirmed receipt has an accessible initial image for its owner. |
| Review accountability | Every admin resolution has remarks, a history change and a citizen notification. |
| Privacy | Zero unauthorized evidence reads in the role and ownership test matrix. |
| Model quality | Measure category accuracy, false rejection of valid reports and false acceptance of unrelated images on a labelled test set. Establish thresholds before release. |

**Reading guide.** Sections 2–7 describe the implementation unless marked as a target or recommendation. Section 8 identifies release decisions and operational gaps.

## 2. User Journeys & Information Architecture

### Navigation and access

The application uses URL fragments. A page refresh loads the same client application. The router interprets the fragment after session restoration.

| Destination | Route | Access and behavior |
| --- | --- | --- |
| Home, About | `/`, `#/home`, `#about` | Public. About scrolls to the existing section. |
| Account | `#/sign-in`, `#/sign-up`, `#/forgot-password`, `#/reset-password` | Dialog modes. Recovery takes priority over normal navigation. |
| Maps | `#/citizen/map` | Guests see the basemap. Signed-in citizens see their saved points and approximate published points. |
| File a Complaint | `#/citizen/report` | Active citizen. Four gated steps in one route. |
| Explore Issues, View All Reports | `#/citizen/explore/mine` | Both default to the owner’s list. The community switch hides when no public reports are returned. |
| Community | `#/citizen/explore` | Signed-in citizen. Reviewed public summaries and support actions. |
| Complaint detail | `#/citizen/complaints/:id` | Owner access by UUID. Reference numbers are display identifiers. |
| Account shortcuts | `#/citizen/profile`, `#/citizen/notifications` | Signed-in citizen. Header avatar and bell. |
| Administration | `#/admin`, `#/admin/complaints` | Overview and register. Matching legacy admin-preview links still work. Other design previews are development-only. |

### Core journeys

1. **Submit.** Stage a photo → Submit Photo → inspect suggestions and location → edit → review → authorize → submit → receive the saved reference. The next step stays locked until its prerequisites pass.
2. **Review.** Find a reference → inspect details and evidence → verify → assign an internal department → start work → enter resolution remarks → resolve. The reviewer may instead reject with a reason or confirm a duplicate against an earlier record.
3. **Follow up.** Open notifications or personal reports → inspect history and evidence → give feedback or request reopening after resolution.

### Redirects and exceptions

A guest requesting a protected citizen route goes to sign-in. An allowlisted return path survives in session storage. Dismissal returns home. Active admins entering citizen services are redirected to administration. The legacy citizen root returns home and the legacy complaint list opens the personal scope.

An unrelated image returns the reporter to photo selection and locks later steps. An uncertain result or provider failure permits manual entry. GPS failure allows retry or manual coordinates. A partial upload keeps the saved reference for recovery. A stale review requires reload.

## 3. UI/UX & Design System

### Layout skeleton

- **Public and citizen screens.** A sticky header carries the emblem, primary navigation and session actions. The desktop navigation collapses into a menu below the extra-large breakpoint. The citizen shell has no persistent sidebar.
- **Account entry.** A two-column dialog combines a city image and a white form. At 800 px and below, the image area becomes a compact brand strip.
- **Reporting.** A step bar and local step rail communicate progress. Evidence and editable fields sit side by side on wide screens and stack below 1100 px. The confirmation provides a printable receipt.
- **Exploration.** A bounded 1320 px canvas contains filters, count chips, a map summary and a two-column grid. Cards become one column at 600 px. A location list complements map markers.
- **Administration.** A separate workspace uses a 256 px sidebar, a 72 px compact state, a mobile drawer, a register and a scrollable review dialog.

### Token reference

| Purpose | Values and use |
| --- | --- |
| Surfaces | Canvas `#F8FAFC`, cards `#FFFFFF`, hairlines `#E2E8F0`, form borders `#CBD5E1` |
| Text | Primary `#0F172A`, citizen ink `#102642`, muted `#475569`, admin navy `#172B45` |
| Actions | Civic orange `#EA580C`, darker filled action `#C2410C`, secondary navy `#193B70` |
| Semantics | Information `#2563EB`, warning `#B45309`, success `#15803D`, danger `#B91C1C`. Always pair color with text. |
| Type | Inter with system fallbacks. Body 14–16 px, citizen headings 1.9–2.75 rem, tabular counts, monospace report metadata. |
| Spacing | Common intervals 8, 12, 16, 24 and 32 px. Form controls typically 44–48 px high. Inputs use 10 px corners. Dialogs use 16–22 px. |

### Interaction contract

Default controls have explicit labels. Hover adds subtle elevation, image scaling or color change. Keyboard focus remains visible with a contrasting outline. Disabled steps show locks. Loading states describe the operation and prevent repeat submission. Empty views distinguish no records from no matches. Errors name the action that can recover the draft.

**Motion guidance.** Keep feedback brief, with 150–300 ms transitions for ordinary controls. Reserve longer sequences for capture and confirmation. Honor reduced motion, preserve meaning without animation and remove motion and interactive controls from print output.

## 4. Frontend Architecture

### Modules and ownership

| Source | Responsibility |
| --- | --- |
| `src/App.tsx`, `src/auth/AuthProvider.tsx` | Hash navigation, session and profile restoration, recovery routing, role gates and unread badge |
| `src/components/` | Public content, shared header and account dialogs |
| `src/citizen/CitizenPanel.tsx`, `Pages.tsx` | Citizen orchestration, details, notifications, feedback and profile |
| `src/CivicConnectApp.jsx`, `src/citizen/ReportWizard.tsx` | Wizard UI and typed adapter for analysis, coordinates, submission and confirmation |
| `src/citizen/live.ts`, `api.ts`, `submission.ts` | View models, authenticated HTTP and operation keys |
| `ExploreIssues.tsx`, `IssueMap.tsx`, `EvidencePhoto.tsx` | Lists, Leaflet lifecycle and authorized image previews |
| `src/admin/LiveAdminPreview.tsx`, `ComplaintReview.tsx` | Live register, related reports, details and versioned decisions |

### State and data flow

- **URL state** selects screen, scope and complaint identifier. Filter choices, selected markers, modal state and the wizard step live in React state. Refreshing the page can lose unsaved draft fields.
- **Session state** uses the Supabase client and React context. Tab storage holds the validated return path and operation keys keyed by user and content fingerprints.
- **Server state** stays authoritative in PostgreSQL. Component effects fetch snapshots. There is no global query cache. Mutations trigger explicit reloads. The unread badge and open notification list poll every 30 seconds. Detail views require reopening or refreshing to see external changes.
- **Transport** uses the API wrapper for protected REST calls and the Supabase client for selected RPCs and account operations. The wrapper retries an unauthorized GET once after a same-user token refresh. It does not blindly replay writes. Normal fetches time out after 15 seconds and multipart calls after 35 seconds.

### Accessibility and performance

Use labelled native fields, semantic buttons, accessible dialogs, visible focus, status announcements and keyboard-reachable alternatives to spatial controls. Cancel stale requests, revoke object URLs, stop camera tracks and remove Leaflet listeners on unmount.

**Proposed budgets.** At the 75th percentile on representative mobile hardware, target LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1. Target initial compressed transfer ≤1.5 MB. The latest single-file build was approximately **6.2 MB gzip**, above budget. Separate large images and route bundles before public hosting. These timings have not been measured in production.

## 5. Backend & API Layer

### Service boundaries

Node.js and Express mount versioned routes under `/api/v1`. Middleware assigns request context, applies response headers, checks configured origins and limits requests. Dedicated upload handlers run before the normal JSON parser. Route handlers validate input, authorize the actor and call repositories or provider adapters.

| Contract | Purpose |
| --- | --- |
| GET `/health`, `/ready`, `/auth/me` | Liveness, dependency readiness and verified identity. Identity requires a token. |
| GET `/complaint-categories`, GET/POST `/complaints`, GET `/complaints/:id` | Catalogue, owner listing, creation and detail |
| GET/POST `/complaints/:id/evidence` | List metadata or attach multipart evidence. Append `/:mediaId/download` for a private WebP response. Admin downloads use the additional `/admin` prefix. |
| GET `/ai/status`, POST `/ai/analyze-image` | Availability and structured image advisory |
| GET `/geospatial/nearby`, POST `/geospatial/distance` | Approximate nearby results and distance calculations |
| Complaint subresources | GET tracking, status-history, jurisdiction, duplicate-candidates, ai-duplicate-assessment, routing and routing-history. GET/POST feedback, POST reopen and GET/POST/DELETE support. |
| GET `/notifications`, `/notifications/unread-count` | Read feed and badge. PATCH `/notifications/:id/read` or `/notifications/read-all` marks items read. |

### Contracts and integrity

REST success uses `{success:true, data, requestId}`. Failure uses `{success:false, error:{code,message}, requestId}`. Binary downloads bypass the JSON envelope. Supply a bearer session token and a distinct `Idempotency-Key` for creation and upload. Common outcomes include 400 invalid input, 401 missing identity, 403 forbidden, 404 unavailable record, 409 conflict, 413 oversized media, 415 unsupported type, 429 throttled and 503 unavailable dependency.

Supabase RPCs have their own data/error contract. `civic_admin_complaint_preview` lists summaries. `civic_admin_review` accepts a reference, operation, expected version and optional detail. Operations include read, verify, assign, start, resolve, reject and duplicate. A row lock and version comparison protect concurrent writes. Database triggers append status history and create notifications. There is no application GraphQL endpoint, external event bus or push subscription.

### Default limits

JSON bodies default to 100 KB. API traffic defaults to 120 requests/minute and identity checks to 30/minute. Creation and evidence upload each default to 10 per user per 10 minutes. AI permits three attempts/minute and 20/day per user, 100/day per process and two simultaneous operations. One transient retry consumes another attempt. Environment overrides and provider quotas may further constrain requests.

## 6. Data & Media Pipeline

### Entity model

| Relationship | Rule |
| --- | --- |
| Auth user → profile → complaints | The profile identifies role and account state. One citizen can own many complaints. UUIDs identify records. Unique human-readable references support lookup. |
| Category → complaints | The active catalogue constrains submissions. Model output must match an approved category ID. |
| Complaint → media, status history, notifications | One-to-many. Media stores metadata and private object references. Status history is append-only. Notifications belong to recipients. |
| Complaint → admin reviews | Private review records capture reviewer, action, detail and time. Manual assignment is separate from geographic routing. |
| Complaint → original complaint | Optional self-reference when a reviewer confirms a duplicate. The original and subsequent submissions retain separate identities. |
| Complaint ↔ people | Support records connect users and eligible public complaints. Feedback is scoped to the resolution cycle. |

### Lifecycle and geography

Stored states include submitted, pending, in progress, resolved, rejected and reopened. Verification and department assignment are separate attributes. Verification normally moves a submitted complaint to pending. Resolution needs at least five non-whitespace characters of remarks. The associated notification includes that explanation. A confirmed duplicate closes as rejected with an original reference.

For candidate matching, the database compares earlier non-rejected complaints in the same category within 300 metres. Exact processed-image hash, equal trimmed case-normalized descriptions or identical coordinates can qualify. The register groups connected matches on the current page. A match is advisory. This approach can miss alternate views of the same issue.

### Query and storage strategy

B-tree indexes support owner/date, status/date, recipient/read/date, media and history lookups. PostGIS GiST indexes cover private and public points and jurisdiction boundaries. Public results require publication, verification, a public summary and an eligible active status.

Personal listings fetch up to five pages of 50. Community and admin pages display 30 and 25 rows respectively and request one extra row to detect more results. Local counts and filters describe loaded rows. Private responses use no-store caching. Image previews load near the viewport and release blob URLs on cleanup.

### Media lifecycle

1. Validate JPEG, PNG or WebP up to 5 MiB. The server checks type and decoding, limits input to 25 million pixels and uses Sharp to orient, resize within 1920 × 1920, strip metadata and encode WebP at quality 85.
2. When authorized, send processed image data and the approved catalogue to the model. Validate structured output. A negative result returns to capture. Uncertainty permits manual review.
3. Save the complaint, reserve a private object, upload and verify size and hash before finalization. The trusted adapter uses only `complaint-evidence` and `additional-evidence`. Ambiguous failures enter recovery. Confirm the initial evidence record before issuing the receipt.

## 7. Diagrams

### System context

```text
 Visitor          Reporter          Administrator
    |                 |                    |
    +-----------------+--------------------+
                      v
             React browser application -----> Map tile provider
                 |              |
    Auth / scoped RPCs          | REST / bearer token
                 |              v
                 |       Express application ----> Gemini (optional)
                 |              |         |
                 v              v         v
             Supabase Auth + PostgreSQL   Private Storage
                             + PostGIS    via evidence adapter
                                 |
                      History and notifications
```

### Key sequence · submission and review

```text
 Reporter       Browser          API            Database / Storage
    | photo        |              |                     |
    |------------->|-- analysis ->|-- optional Gemini    |
    |<-- editable suggestions ----|                     |
    | authorize    |              |                     |
    |------------->|-- create --->|--- save complaint ->|
    |              |<-- UUID and reference -------------|
    |              |-- upload --->|--- reserve/write --->|
    |              |              |<-- verify/finalize --|
    |              |-- confirm -->|--- read metadata --->|
    |<-- receipt --|<-------------|<--------------------|
    |              |                                    |
 Admin browser ----+-- review RPC with expected version ->|
                   |       lock, validate, record action |
                   |       append history, notify, commit|
 Reporter browser -+-- poll ----->|--- read notices ---->|
```

If upload confirmation fails, the browser retains the saved reference and offers retry. A version conflict prevents an administrator from overwriting a newer decision.

### Component hierarchy

```text
 App                                      Express
 +-- AuthProvider                         +-- Context / origin / limits
 |   +-- AppRoutes                        +-- Session and role checks
 |   |   +-- Header / Home / LoginDialog  +-- Complaint and citizen routes
 |   |   +-- CitizenPanel                 |   +-- Repositories / SQL RPCs
 |   |       +-- ReportWizard             +-- Evidence routes
 |   |       +-- ExploreIssues / Map      |   +-- Sharp / trusted adapter
 |   |       +-- Details / Notifications  +-- AI service / Gemini provider
 |   +-- LiveAdminPreview                 +-- Geography / routing
 |       +-- Register / ComplaintReview   +-- Health / error handling
 +-- Design preview (development only)
```

## 8. Security, Observability, Deployment & Trade-offs

### Trust boundaries and privacy

The browser receives the public Supabase URL, publishable key and API base URL. Keep the Gemini credential and evidence secret in server-only configuration. Ignore local environment files in Git. A publishable key identifies the project. User sessions and database policies determine access.

Express verifies the bearer identity and reads the trusted account role. Citizen writes require an active citizen. Admin review functions check active administrator status in the database. Owner policies restrict complaint reads. Private downloads validate the complaint/media relationship before the storage adapter reads bytes. The browser never selects a privileged storage path.

Automatic Gemini analysis requires approved configuration in local development. Other enabled environments require the supported consent flow. Treat images, location and account data as sensitive. Before public release, define retention, erasure, external processing notices, map-provider disclosures and incident ownership. No compliance certification is claimed.

### Operations and proposed service objectives

Pino logs and request IDs support API investigation. Health and readiness are separate. Database review records support decision audits. Central dashboards, distributed tracing and service objectives are proposals. Never attach tokens, photo bytes, exact coordinates or private narratives to operational logs.

| Proposed indicator | Pilot objective and response |
| --- | --- |
| API availability | 99.5% monthly successful eligible requests. Investigate repeated readiness failures and elevated 5xx rates. |
| Read latency | p95 below 800 ms for ordinary API reads. Measure media and model requests separately. |
| Notification freshness | 95% visible within 60 seconds on an active connected tab. Check polling failures and database triggers. |
| Recovery | Monitor incomplete uploads, stale decisions and provider throttling. Reconcile ambiguous uploads before retrying destructive operations. |

### Release process and trade-offs

Local development uses Vite on 5173 and Express on 5000. Use separate credentials and isolated data for test and production. The production build includes live admin routes. Building the artifacts does not deploy them. No repository GitHub Actions workflow was found.

**Recommended CI/CD.** Install locked dependencies in both packages → type-check → run backend and isolated SQL tests → build both packages → run browser and credential checks → review migration dry run → approve release → smoke-test readiness, roles and receipt recovery. Serve over HTTPS, configure exact origins, evaluate proxy settings and provide HSTS at the hosting edge. Retain the previous artifacts and use reviewed forward database fixes.

**Decision record.** Direct RPCs reduce extra API hops but require independent database authorization and monitoring. Polling keeps operations simple but adds delay and request volume. Separate media writes make retries possible but require reconciliation. In-memory rate counters suit a single instance and need shared enforcement before horizontal scaling. The single-file build simplifies handoff but increases initial transfer.

**Review anchors.** See `src/App.tsx`, `src/citizen/`, `src/admin/`, `server/src/app.ts`, `server/src/config/env.ts`, `supabase/migrations/` and `supabase/tests/admin_review_smoke.sql`.
