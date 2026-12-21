# Backend authentication and authorization

Step 03.2 adds `GET /api/v1/auth/me`. The public health and readiness routes remain independent of a citizen session. The frontend keeps using Supabase Auth directly and does not call this endpoint yet.

## Verification flow

1. Accept a single case-insensitive Bearer credential in the Authorization header. Detect duplicate wire headers through Node's `headersDistinct`. Reject empty, malformed, ambiguous or oversized credentials locally. Tokens have an 8 KiB limit and must have three nonempty base64url JWT segments. Query parameters, cookies and request bodies are ignored for authentication.
2. Use a stateless Supabase SDK client with the project's publishable key and call `auth.getUser(accessToken)`. Supabase Auth performs cryptographic and session checks. No local signing secret, algorithm selection or JWKS cache is required. After successful provider verification of the exact token, enforce issuer `<SUPABASE_URL>/auth/v1`, authenticated audience and token role, UUID subject matching the verified user, and expiration. Decoded claims cannot authorize a caller by themselves.
3. Require a provider email address and a valid `email_confirmed_at`. Reject a currently banned identity. User metadata does not establish confirmation, role or account eligibility. Google configuration was left as is; any future OAuth identity must satisfy the same trusted Supabase email confirmation checks.
4. Create a new typed SDK client with the verified access token captured in its request-local callback. Read only `id,role,account_status` from `profiles` using its RLS-protected own-row query. Reject missing or mismatched profiles, unknown roles, unknown account statuses and permission denials. There is no role fallback, profile creation or privileged client.
5. Expose an immutable, non-enumerable request context. Return only the user ID, email verification boolean, application role, and account status. Keep access tokens, email addresses, claims and metadata out of HTTP responses and logs.

Authentication and profile retrieval share a 5-second default budget controlled by `AUTH_VERIFY_TIMEOUT_MS`. The SDK uses abortable fetch and the profile query disables automatic retry. Client disconnect and deadline cancellation stop waiting and abort both dependency requests. A provider or database outage returns a safe 503. Explicit credential or session rejection returns a 401 with a Bearer challenge. Explicit expiration signals return `TOKEN_EXPIRED`; provider rejections without an expiration-specific code are reported as invalid credentials. The authenticated profile response uses `Cache-Control: no-store`.

The authenticated endpoint has an additional 30-requests-per-minute default limiter per source IP, in addition to the global limit. Configure `AUTH_RATE_LIMIT_MAX_REQUESTS` and `AUTH_RATE_LIMIT_WINDOW_MS`. The limiter runs before provider verification. Forwarded client addresses are ignored. Logs contain a server-generated request ID, outcome category, coarse dependency reason when applicable, HTTP status and duration. Request payloads and dependency error messages are excluded.

## Authorization matrix

The roles below are application roles from `profiles`. Supabase's JWT role `authenticated` is a database execution role and grants no Civic Connect administrative privileges.

| Identity | Health / readiness | Own `auth/me` | Citizen reads | Citizen mutation | Future admin |
| --- | --- | --- | --- | --- | --- |
| Anonymous / invalid | Allowed | 401 | Denied | Denied | Denied |
| Valid session, email unverified | Allowed | 403 | Denied | Denied | Denied |
| Active Citizen | Allowed | Allowed | Own/approved rows under RLS | Only eligible operations | Denied |
| Suspended or disabled Citizen | Allowed | Allowed | Only reads retained by RLS | Denied | Denied |
| Active Admin | Allowed | Allowed | No blanket citizen or ownership bypass | No blanket mutation permission | Explicit routes and case authorization required |
| Suspended or disabled Admin | Allowed | Allowed | No additional privileges | Denied | Denied |

Only `auth/me` is implemented in the protected API. The other columns describe policy foundations. Supabase owns refresh, expiry and logout. The frontend refreshes its access token through the existing SDK. The backend checks the supplied access token on each protected request and does not issue, persist or refresh tokens. Session revocation can be detected when Supabase Auth rejects the request; immediate invalidation of all previously issued access tokens at logout has not been verified. The profile is checked on every request and is not cached.

## Step 03.3 integration contract

Apply authentication first, then the applicable citizen read, citizen mutation or active Admin guard. Validate the body and route parameters separately. Derive the actor from `req.auth.user.id`, and run scoped queries with `req.auth.client`. Use trusted repository results for ownership; treat absent and RLS-withheld resources identically. Never authorize using client-supplied owner IDs. The current complaint column grants exclude private ownership fields from browser reads. Future repositories must use RLS-scoped owner queries or an explicitly approved database operation appropriate to the use case.

For mutations, enforce actor status, ownership and lifecycle state together in the database transaction. A preflight ownership check cannot replace the database guard. Step 03.3 uses the narrowly scoped `civic_create_complaint` RPC. Citizen table access still excludes direct complaint writes. Preserve request IDs, centralized safe errors, redacted logs and RLS. See [complaint management](COMPLAINTS.md) and the [database authorization contract](../supabase/BACKEND_CONTRACT.md).

## Verification status

All 23 automated tests passed, including simulated auth and authorization, safe error categories and concurrent outgoing SDK headers. Compiled loopback API checks verified public health/readiness, preflight, no-store and request IDs, plus 401 for missing, malformed and unsupported credentials. Hosted Supabase returned HTTP 403 with `bad_jwt` for both deliberately invalid synthetic tokens, and the backend returned HTTP 401 with `INVALID_ACCESS_TOKEN`. The hosted JWKS endpoint returned one advertised key. The implementation delegates verification to Supabase and does not infer which signing algorithm issued a particular user token from that key count.

All five rollback-only SQL suites and the anonymous API regression passed. The linked project has zero verified accounts, so no live authenticated success was tested. Complete the [two-account checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md) before exposing real complaint endpoints. No Auth, database migration, RLS or Storage changes were required.

Reference. [Supabase JavaScript getUser](https://supabase.com/docs/reference/javascript/auth-getuser), [Supabase JWT signing keys](https://supabase.com/docs/guides/auth/signing-keys).
