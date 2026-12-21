# Evidence management | Step 03.4

**IMPLEMENTED — STORAGE CONNECTIVITY VERIFIED — LIVE AUTHENTICATED EVIDENCE TESTING DEFERRED.** Metadata reads use the citizen-scoped Supabase client. The isolated adapter passed its read-only probe against both private citizen evidence buckets. End-to-end uploads and downloads still require verified test accounts and approved complaint fixtures. See [local setup and rotation](EVIDENCE_ADAPTER.md).

## Credential boundary

The current private evidence buckets have no citizen policies. The publishable key cannot upload or retrieve these objects. A signed URL also needs a privileged signer and would grant access to its holder until expiry. Direct citizen policies would change the existing authorization boundary. Prefer a separately provisioned, independently bucket-scoped credential if the project supports one. No such credential was identified in the approved workspace configuration.

Step 03.4.1 authorizes a dedicated server-only `SUPABASE_EVIDENCE_SECRET_KEY`. The composition root enables the isolated adapter through the two-bucket probe. Put-without-overwrite, bounded read, and the five trusted evidence RPCs are the only privileged operations used. A Supabase secret credential can bypass RLS and has permissions beyond that application allowlist. Keep it in the backend environment. Hosted end-to-end tests still require authorized verified accounts, approved categories, and safe fixture retention.

## API and limits

| Endpoint | Behavior |
| --- | --- |
| `POST /api/v1/complaints/:id/evidence` | Verified active Citizen and own submitted, unverified complaint. Single multipart `file` plus optional `evidence_type` of `initial_report` (default) or `additional_evidence`. Requires `Idempotency-Key` (16–128 safe ASCII characters). With trusted Storage, returns 201 with media UUID and Location, or 200 for a completed replay. |
| `GET /api/v1/complaints/:id/evidence` | Verified Citizen, own complaint. Up to 50 completed citizen-visible image metadata records ordered by creation time and UUID. |
| `GET /api/v1/complaints/:id/evidence/:mediaId` | RLS-scoped completed image metadata. Missing and withheld IDs return 404. |
| `GET /api/v1/complaints/:id/evidence/:mediaId/download` | RLS-scoped, then trusted resolution and bounded binary retrieval. Uses a fixed attachment name, WebP MIME, no sniffing and private no-store. Missing or integrity-mismatched objects fail safely. |
| `DELETE` | Deferred. Complaint evidence is retained pending an approved lifecycle and deletion audit policy. |

Output metadata includes type, MIME, processed size, dimensions and creation time. It excludes bucket, Storage path, hashes, operation state and EXIF. Historical permitted reads remain available to restricted accounts. No resolution evidence, replacement, case state transition, automatic verification or routing is enabled. The SQL operation permits one primary and five additional files per complaint and includes pending/recovery reservations in those quotas.

Busboy limits input to one 5 MiB file, one small field, and 5 MiB plus 16 KiB total multipart size. Sharp verifies JPEG, PNG or WebP signatures against MIME and decodes with a 25-megapixel limit. It rejects animation, damaged input and unsupported formats. Orientation is applied before resizing to fit 1920×1920, without cropping or upscaling. WebP at quality 85 maintains alpha and drops input metadata. Only the derivative is stored. SHA‑256 hashes of input and derivative, format, dimensions and byte sizes record provenance. Hashes do not establish camera authenticity, when an event occurred, or whether it depicts a real civic issue. See [Sharp input options](https://sharp.pixelplumbing.com/api-constructor/) and [Sharp output behavior](https://sharp.pixelplumbing.com/api-output/).

An instance accepts at most two in-flight uploads through processing and storage, with no unbounded queue. During buffer concatenation, encoded buffer exposure can transiently approach 30 MiB across two requests including output buffers, apart from native decode/encode memory. The 25-megapixel input cap limits decoded pixels, while native overhead depends on the format and decoder. Sharp uses a six-second native pipeline timeout, and the request body and adapter calls have bounded deadlines. The global pre-authentication limiter and a separate verified-Citizen upload limiter apply. Defaults are 10 upload attempts in 10 minutes. Filenames, paths, hashes, keys and raw dependency errors stay out of logs.

## Database and integration

Migration `20261207000300` adds dimensions to `public.complaint_media` and one RLS-enabled operation table in `civic_private`, keeping the public app table count at 11. Pending or recovery operations cannot appear in citizen metadata. It adds five RPCs executable by `service_role` only. Postgres rechecks the supplied verified actor, locked complaint eligibility and atomic quotas. The operation UUID generates an immutable bucket-relative WebP path. Finalization checks managed Storage object existence, size and MIME, then attaches metadata and completes the operation in one DB transaction. The adapter must verify bytes for any proposed recovery and use the recorded processed hash. The SQL catalog check itself does not hash Storage bytes. The service caller is trusted to supply the actor from Express's verified identity. Anonymous and authenticated roles cannot invoke these RPCs.

The generation and ownership contract for Step 03.5 uses the existing complaint coordinates. EXIF is discarded, so evidence cannot supply a jurisdiction or location assertion. Step 04 may consume a completed derivative through an approved worker boundary, with bounded access and separate analysis authorization. Technical validation and the provenance hashes do not constitute AI verification or trigger routing. The frontend remains on the browser demo and must not switch to the evidence API until verified-account and Storage tests pass.

See [recovery](EVIDENCE_RECOVERY.md) and the [integration checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md).

## Verification and files

- **Pass, automated and injected dependencies.** All 40 backend tests passed, including eight evidence tests, real Sharp processing, malformed inputs, metadata removal, private download checks, idempotent replay and ambiguous failure handling.
- **Pass, live local and rollback-only SQL.** All four compiled evidence routes rejected anonymous requests. The linked migration history includes `20261207000300`; all seven SQL suites passed. The new SQL suite simulated trusted execution, verified role grants and rejected finalization without an actual object. Live anonymous RPC denial returned HTTP 401 with SQLSTATE 42501.
- **Pass, build and simulated browser.** Frontend and backend type checks and builds passed. Both generated type files match. The compiled runtime started and shut down cleanly. Simulated frontend Auth, profile, avatars and camera-to-mock-report passed.
- **Pending final integration.** Live authenticated evidence upload and download require verified accounts and approved complaint fixtures. Independent concurrency testing requires an isolated database. The linked project had zero verified accounts, approved categories, and Storage objects during validation.

New files are the evidence modules under `server/src/evidence/`, `server/tests/evidence.test.ts`, this document, `server/EVIDENCE_RECOVERY.md`, the forward migration and `supabase/tests/evidence_management_smoke.sql`. Updated backend wiring, environment example, dependency files, API and security docs, database types, SQL regression runner, anonymous probes, Storage docs and the integration checklist. Frontend runtime source and prior migration files were preserved.
