# Civic Connect submission

The current academic submission includes a [project report](submission/Civic-Connect.pdf), an [editable report](submission/Civic-Connect.docx) and a [presentation](submission/Civic-Connect.pptx). The team and group number follow the existing presentation.

The local citizen entry is `/#/home`. Use `/#/admin/complaints` in a separate admin session for review. The project demonstrates internal assignment and recorded resolution. It has no government affiliation. The homepage gallery remains illustrative.

## Historical Step 05 integration report

Deadline is 9 December 2026. The final local build passed at 17:08 IST on 8 December 2026.

**Approved category catalogue configured. Hosted end-to-end verification awaits the owner's authorized signed-in submission.** The repository includes an isolated presentation walkthrough.

## Step 05.11 hosted verification

| Milestone | Result |
| --- | --- |
| 05.11.1 | Audited the existing stack and confirmed the local frontend, health and readiness returned HTTP 200. The initial hosted catalogue was empty and one verified account existed. Git metadata was unavailable. |
| 05.11.2 | Applied `20261208000100_civic_approved_complaint_categories.sql` after rollback-only replay and dry run. Hosted history now lists 15 migrations. All 12 approved categories are active, with unique names and slugs. No department or mapping rows were created. |
| 05.11.3 | Opened the normal sign-in page for owner-assisted authentication. Public checks confirmed the identity and category routes require authentication. |
| 05.11.4–05.11.5 | Awaiting the owner's reviewed single submission. Live complaint, private evidence, retrieval, tracking and refresh verification remain open. |
| 05.11.6 | All 73 backend tests and 11 rollback-only SQL suites passed. Anonymous API checks, both production builds, compiled startup and Chrome at 1440, 768 and 390 pixels passed. The evidence adapter passed read-only checks and the four buckets remain private. All 14 historical hashes matched. |
| 05.11.7 | Prepared the [synthetic demo image](civic-connect-demo-test-road.png) and updated the [presentation walkthrough](PRESENTATION_WALKTHROUGH.md). Signed-in captures remain clearly labelled simulations pending genuine verification. |

The hosted catalogue contains Roads & Potholes, Garbage & Waste Management, Streetlights, Water Supply, Drainage & Sewage, Public Infrastructure, Traffic & Road Safety, Sanitation & Public Hygiene, Parks & Public Spaces, Electrical Infrastructure, Environmental Issues and Other Civic Issues. These are application categories. The existing API sorts by name and ID, and the selector uses the actual backend identifiers.

The hosted catalogue has row-level security enabled. The authenticated database role cannot insert, update or delete category records. The anonymous category endpoint returned HTTP 401. The frontend build contained neither configured server key. Both AI flags remain off and Step 05.11 consumed zero generation attempts. No labelled hosted demo complaint was present at the latest read-only check.

| Step | Integration evidence | Remaining gate |
| --- | --- | --- |
| 05.1 | Audited the existing mock, runtime, API and database contracts. The linked baseline has 14 migrations. | Git metadata is unavailable in this workspace. |
| 05.2 | Preserved Supabase Auth, profile and avatar and added the backend Citizen identity check. The reporting route redirects signed-out users. | Hosted login and account actions need an authorized verified session. SMTP and Google OAuth remain open. |
| 05.3 | Centralized the authenticated API client, fixed-origin requests, timeouts, cancellation, request IDs and safe read refresh. | Live signed-in contract checks remain pending. |
| 05.4 | Existing camera plus supported file selection, optional bounded coordinates, protected upload and download. Simulated upload retry retained the complaint and key. | Physical camera and live authenticated Storage write/read remain pending. |
| 05.5 | Real submission and finalization checks in the existing five stages, optional AI consent UI and manual fallback. The final synthetic Gemini call passed. | Hosted complaint writes require the approved catalogue and authorized fixtures. Citizen Gemini is disabled. |
| 05.6 | Public coarse screening before submission when coordinates exist, owner checks after submission and pending routing display. | Official boundaries and mappings, trusted routing and visual duplicate comparison. |
| 05.7 | Live API reads power case detail, timeline, evidence, feedback, support and reopening. | Live authenticated case and lifecycle tests. |
| 05.8 | Dashboard, public coarse map and notifications use API data. Notification read state uses owner-scoped writes. | Live authenticated verification and optional Realtime. |
| 05.9 | Backend and SQL regression plus a simulated browser reporting, evidence retry and refresh run. | Hosted cross-account and independent concurrency and representative performance. |
| 05.10 | Local application, documentation, diagrams and screenshots for the presentation. | Hosted end-to-end acceptance remains conditional. |

## Integration matrix

| Screen | Component | Data now used | Authorization and prerequisite |
| --- | --- | --- | --- |
| Profile | AuthProvider, CitizenProfile, Avatar | Supabase profile and avatar APIs | Existing owner RLS, verified session |
| Dashboard and My Complaints | CitizenPanel, Overview, Complaints | GET complaints, categories, notifications and unread count | Verified Citizen, scoped backend |
| Report | ReportWizard | GET AI status/categories/nearby, POST complaint and multipart evidence, GET saved complaint/evidence | Active verified Citizen, approved category, private evidence adapter |
| Complaint detail | Details | GET complaint, tracking, evidence, duplicate assessment, jurisdiction and history; citizen actions | Verified owner and operation-specific account eligibility |
| Explore and Map | Complaints, IssueMap | GET public nearby; eligible support mutations | Coarse reviewed public projection; active Citizen for writes |
| Notifications | Notifications | GET notification list and PATCH read operations | Verified owner; active account for mutations |
| Public landing | Existing homepage components | Existing illustrative gallery and explanation assets | Public |

No new dependencies. Normal Citizen screens use backend data. The presentation browser fixture was isolated and did not write to Supabase. The tab stores only operation keys and hashes to support retry, separate from the existing Supabase session. The core UI code and local regression results do not establish live authenticated success. [AI live results](../server/AI_LIVE_VERIFICATION.md) · [Open requirements](../supabase/FINAL_INTEGRATION_CHECKLIST.md)

## Final regression and security

- 73 backend tests and 11 rollback-only SQL suites passed. Hosted anonymous API checks and compiled backend anonymous route guards passed.
- Frontend and backend TypeScript and production builds passed. The normal frontend, health and readiness URLs returned HTTP 200. The compiled backend also verified approved evidence connectivity.
- At Step 05 the 14 migration hashes matched and the hosted catalogue was empty. Step 05.11 adds only the approved catalogue migration. Four Storage buckets remain private and the two approved evidence buckets passed the read-only adapter probe. No hosted test accounts, complaints, receipts or media objects were created by these steps.
- Public Chrome checks passed at 1440, 768 and 390 pixels. The isolated signed-in run covered manual reporting, simulated upload failure and recovery with the same evidence key, confirmation, status history, notifications, account sign-out and refresh. A tablet reporting overflow was corrected and rechecked.
- Browser files contained no Gemini or evidence secret. General AI and the live-test flag remain off. The free-tier eight-attempt budget is exhausted. Physical device verification and production acceptance remain open.

Three local health round trips measured 47, 9 and 8 ms. Readiness measured 878, 12 and 11 ms. These observations cover a single local instance and include a likely cold dependency check. They do not measure production performance.

Frontend code changed in `src/App.tsx`, `src/citizen` and `src/vite-env.d.ts`. The public API base URL was added to the frontend example. Documentation is linked from the root README. Presentation captures are in [docs/screenshots](screenshots), with simulated screens clearly labelled.
