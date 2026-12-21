# Civic Connect Storage | Phase 1, Step 02.4

Applied migration `20261206000300` on MINOR PROJECT (`kvkucyelmhucimsklnrl`). The two earlier migrations remain in the remote history.

| Private bucket | Limit | SDK object path |
| --- | ---: | --- |
| `avatars` | 2,097,152 bytes | `{user_id}/{file_uuid}.{extension}` |
| `complaint-evidence` | 5,242,880 bytes | `{citizen_id}/{complaint_id}/{file_uuid}.{extension}` |
| `additional-evidence` | 5,242,880 bytes | `{citizen_id}/{complaint_id}/{file_uuid}.{extension}` |
| `resolution-evidence` | 5,242,880 bytes | `{complaint_id}/{file_uuid}.{extension}` |

All buckets allow `image/jpeg`, `image/png`, and `image/webp`. The SDK accepts the bucket separately from the object path. Use lowercase UUID v4 filenames and `jpg`, `png`, or `webp`; avoid user names, emails, and phone numbers in paths.

## Access and reference integrity

Authenticated users with active profiles must match both the avatar directory and Storage's trusted `owner_id` to insert or read an avatar. The same ownership rules apply to deletion, which additionally locks the profile row and rejects deletion of the current reference. There is no object UPDATE policy. Anonymous users and citizen clients have no policies on the evidence buckets, and anonymous users have no avatar policy.

`profiles.avatar_path` stores only the private object path. The existing personal-field UPDATE grant does not include this column. `civic_set_avatar` is a narrow authenticated RPC that compares the caller's expected reference, verifies the new object's directory and Storage ownership, and updates just the caller's active profile. Both the RPC and deletion authorization use a row lock on that profile, so concurrent operations serialize. A table constraint validates that references point to paths in the profile owner's directory. Protected profile attributes remain subject to the existing grants.

## Avatar lifecycle and validation

1. The browser checks the filename extension, declared type, magic bytes, size and image decoding. The source must be non-empty, at most 2 MB, at most 8,192 pixels on either side, and within 24 megapixels.
2. Canvas preserves aspect ratio within 512 × 512 and strips source metadata. JPEG is re-encoded as JPEG. PNG and WebP are encoded as WebP where available, with PNG fallback for transparency. The output is checked against the bucket limit.
3. The user confirms the local preview with Upload Photo. The service checks the verified Auth user with the hosted Auth API, uploads a uniquely named private object without upsert, and then attempts the guarded reference update.
4. The previous object is removed through the Storage API only after the new reference is saved. Removing an avatar first clears the reference. If saving fails, cleanup attempts to remove the new object. The deletion policy protects a new object if a reference update actually committed before a transport failure.
5. Failed or uncertain cleanup records the opaque object path locally under the caller's UUID, with a 25-path cap and a visible notice when cleanup cannot be confirmed. A future maintenance process should inspect unreferenced avatars older than a grace period, recheck the current reference under an appropriate lock, and remove files through the Storage API. Keep active references and in-flight uploads.
6. The panel makes one authenticated download per current avatar path and shares the resulting in-memory blob URL across the header and profile page. Blob URLs are revoked when replaced or unmounted, including logout. Failed or undecodable images show initials. The implementation does not request or persist signed URLs. A future signed-URL surface should use 300-second expiry and avoid logging or persisting the URL.

Client validation and MIME limits are not trusted content inspection. A client can bypass JavaScript and misdeclare a file type. Server-side byte inspection, malware scanning and evidence-quality controls belong to the evidence integration.

## Future complaint evidence

Steps 03.4–03.4.1 added the guarded evidence foundation and isolated adapter while preserving these private bucket policies. The approved adapter requires owner configuration of its backend-only credential. See [adapter setup](../server/EVIDENCE_ADAPTER.md) and [recovery procedure](../server/EVIDENCE_RECOVERY.md).

Reserve a real complaint ID, verify the caller's actual PostgreSQL ownership and complaint state, then upload evidence with narrowly scoped authorization. For resolution evidence, a trusted administrative workflow must validate role and assignment. Never grant access solely from a matching path prefix.

Use `complaint_media.evidence_type` to select the bucket: `initial_report` → `complaint-evidence`, `additional_evidence` → `additional-evidence`, and `resolution_evidence` → `resolution-evidence`. Store the bucket-relative name in `storage_path`, along with `complaint_id`, `uploaded_by`, `media_type`, `mime_type`, `file_size`, and `captured_at`. The database supplies `created_at`. Only publish evidence after storage and metadata are both confirmed. Queue and retry orphan cleanup via the Storage API. Preserve evidence quality instead of using avatar compression rules. Browser mock photographs and complaints stay local.

## Test status and live handoff

- Remote dry run, migration history, bucket privacy, limits and MIME lists were verified. The four buckets held zero objects after setup.
- Rollback-only SQL checks verified policy predicates for own and cross-user paths, invalid paths, all three evidence buckets, active-reference deletion protection, stale writes, and protected profile columns. No Storage metadata rows were fabricated.
- Live anonymous Storage calls were denied for uploads to all four buckets and for signing an avatar URL.
- Hosted inspection found no verified accounts, so authenticated live Storage calls are pending. The project still requires its existing email or OAuth verification process. No test credentials or profile records were persisted.
- To finish live verification, sign in with two authorized, verified accounts. On one, upload JPEG, PNG and WebP samples in Profile, reload to check retrieval, then replace and remove the avatar. From the other account, use its own SDK session to verify attempts to read, upload to, delete or sign the first account's object fail. Exercise over-limit and unsupported-MIME requests directly and verify citizen access is denied in every evidence bucket. Remove only your own test files through the profile UI or Storage API and confirm the test profile has no active reference.

References: [Storage access control](https://supabase.com/docs/guides/storage/security/access-control) · [Storage ownership](https://supabase.com/docs/guides/storage/security/ownership) · [Bucket configuration](https://supabase.com/docs/guides/storage/buckets/creating-buckets)

## Browser and build verification

An isolated Edge session with simulated authenticated Auth, Profile RPC, and Storage responses passed JPEG, PNG and WebP selection and upload, 512 × 512 optimization, invalid and oversized inputs, private display and refresh, initials fallback, replacement, removal, and partial failure recovery. It also verified profile editing, desktop/tablet/mobile widths, public sections, sign-in and logout, dashboard, complaint list, map and notifications routes, and camera-to-local-report submission without Storage calls. TypeScript and the Vite production build passed.

Files added: `supabase/migrations/20261206000300_civic_storage_setup.sql`, `supabase/tests/storage_smoke.sql`, `supabase/STORAGE.md`, `src/lib/avatar-storage.ts`, `src/citizen/Avatar.tsx`.

Files updated: `src/lib/database.types.ts`, `src/App.tsx`, `src/citizen/CitizenPanel.tsx`, `src/citizen/Pages.tsx`, `src/citizen/citizen.css`.
