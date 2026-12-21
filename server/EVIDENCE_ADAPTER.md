# Isolated evidence Storage adapter | Step 03.4.1

The adapter is implemented and its read-only connectivity to both approved evidence buckets is verified. Live authenticated evidence upload and download remain deferred. The ordinary application uses the publishable key and each verified Citizen's request token. The privileged credential stays in the backend-only environment.

## Configure locally

1. In the approved MINOR PROJECT, create a dedicated modern Supabase secret API key for this adapter. The installed SDK supports the modern key through the `apikey` header. Legacy service-role JWTs and publishable keys are rejected. The current bucket policies offer no narrowly scoped privileged credential usable for both the private Storage operations and trusted evidence RPCs. The modern key itself can bypass RLS. The allowlist applies to this application's adapter, independently from the key's underlying permissions. [Supabase API key documentation](https://supabase.com/docs/guides/api/api-keys)
2. Open `server/.env` locally in the IDE, creating it if needed. Enter the credential directly into `SUPABASE_EVIDENCE_SECRET_KEY` and set `EVIDENCE_STORAGE_ENABLED=true`. The [server template](.env.example) lists both names. Keep the value in the backend file covered by the repository's `.env` ignore rule. The loader reads it only from `server/.env` and does not read a root frontend configuration or use a process fallback for the secret.
3. From the repository root run `npm.cmd --prefix server run evidence:reconcile -- --probe`, then restart the server with `npm.cmd run dev:server` or rebuild and use `npm.cmd run start:server`. The probe reads only bucket configuration for `complaint-evidence` and `additional-evidence`. It verifies the pinned project endpoint, exact IDs, private visibility, 5 MiB limits, and JPEG/PNG/WebP MIME allowlists. A successful probe verifies this read-only access. Successful citizen uploads and downloads require separate verification.

The optional adapter stays disabled if opt-in is absent, the secret is missing or invalid, the configured URL differs from the linked project, or either probe fails. Upload and binary download then return `503 STORAGE_UNAVAILABLE` after ordinary authorization. Public health and readiness, ordinary Auth, complaint APIs and authorized metadata reads keep their existing behavior.

For Step 03.4.2, use the dedicated key named `civic_connect_evidence`. The name in the dashboard identifies the key. Enter its secret value in the ignored backend file, save it, and run the probe from the repository root. Keep the existing backend running until the probe passes. After restarting, confirm the startup log reports `evidenceStorage: verified` and that `/api/v1/health` and `/api/v1/ready` both return HTTP 200.

## Trust and recovery

A private closure restricts outbound authenticated traffic to the linked Supabase origin. The credential travels in `apikey`, redirects are refused, and no citizen authorization header is forwarded. The only privileged database surface is the five existing guarded evidence RPCs. Storage access is limited to the two citizen evidence buckets, bucket configuration checks and exact lowercase UUID-managed WebP paths. The workflow checks actor, complaint, reservation ID and bucket before upload, and checks scoped metadata and the resolved object before download.

Storage writes use `x-upsert: false`. Before finalization, the workflow retrieves exactly the reserved object with bounded streaming, checks WebP MIME and expected size, and compares SHA‑256. A lost write response can proceed only if the exact object has the expected bytes. Unknown results move to recovery without deleting anything. Downloads verify that same stored hash and send a private attachment. Socket closure aborts the Storage read. No generic client, list-all, public URL, deletion, or replacement method is exposed.

Run `npm.cmd --prefix server run evidence:reconcile -- --dry-run` for up to 100 stale operation dispositions. The existing trusted database RPC derives paths and checks metadata references. The current database contract has no cleanup claim or fencing mechanism that prevents deletion racing with late finalization. The command therefore performs read-only reconciliation and reports cases that require operator review. See the [recovery procedure](EVIDENCE_RECOVERY.md).

## Rotation and incident response

For scheduled rotation, create a replacement dedicated key, replace the value in `server/.env`, run the read-only probe, restart the backend, verify its startup state and then revoke the previous key. If a key is suspected exposed, disable the adapter and revoke the affected key in Supabase, review project audit and Storage activity, then install a replacement and re-run the probe. Keep cleanup and credential rotation decisions separate from evidence incident examination.

Step 03.5 can use the existing complaint coordinates after review. Evidence metadata and derived images do not supply authoritative geographic state. Keep live evidence-dependent user flows gated pending verified-account tests and isolated concurrency checks. No prior migration or bucket policy changed.
