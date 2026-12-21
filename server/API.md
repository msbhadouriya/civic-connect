# API reference

For the Step 05 browser integration and its verification limits, see the [integration matrix](../docs/FINAL_PROJECT_REPORT.md#integration-matrix).

The [AI API reference](AI_API.md) documents the protected status, image analysis and duplicate assessment routes.

Steps 03.7 through 03.9 add twelve protected [Citizen service endpoints](CITIZEN_SERVICES.md) for tracking, status history, in-app notifications, feedback, support and reopening.

Step 03.6 adds protected read-only `GET /api/v1/departments`, `GET /api/v1/complaints/:id/routing`, and `GET /api/v1/complaints/:id/routing-history`. See the [department routing contract](ROUTING.md).

Step 03.5 adds four protected [geospatial endpoints](GEOSPATIAL.md) for nearby public issues, WGS 84 distance, public duplicate candidates and owner-scoped jurisdiction assessment.

Local v1 base URL is `http://127.0.0.1:5000/api/v1`. Health and readiness are public. The authentication route requires a Bearer access token. Express provides HEAD for each GET. Unknown routes and unsupported methods return 404 for well-formed requests. Browser preflight is served for allowed origins.

| Request | Result |
| --- | --- |
| `GET /api/v1/health` | HTTP 200 and `{"status":"ok","service":"civic-connect-api"}` within the success envelope. Independent of Supabase. |
| `GET /api/v1/ready` | HTTP 200 and `{"status":"ready"}` when Supabase Auth settings is reachable and returns the expected JSON using the configured publishable key. HTTP 503 when the probe times out, the key is rejected, the network fails, or the upstream response is unexpected. |
| `GET /api/v1/auth/me` | HTTP 200 and `{"user":{"id":"verified-user-uuid","emailVerified":true,"role":"citizen","accountStatus":"active"}}` within the success envelope. Verified suspended or disabled users can read their own minimal context. Every auth response carries `Cache-Control: no-store`. |
| `POST /api/v1/complaints` | Active Citizen only. HTTP 201 for creation or 200 for same-payload replay. Both include a relative Location and a receipt containing ID, CC reference, title, category ID, initial status, creation time and replay flag. |
| `GET /api/v1/complaints` | Verified Citizen. HTTP 200 with `{items, pagination: {page, limit, hasMore}}`. Includes only RLS-visible owned records. |
| `GET /api/v1/complaints/:id` | Verified Citizen. HTTP 200 with permitted detail and optional category display data. HTTP 404 for missing or unowned cases. |
| `GET /api/v1/complaint-categories` | Verified Citizen. HTTP 200 with up to 1,000 active category display records sorted by name and ID. An empty database returns an empty array. |
| `POST /api/v1/complaints/:id/evidence` | Active Citizen and own eligible complaint. Requires multipart `file` and Idempotency-Key. Live Storage stays disabled until the [isolated adapter](EVIDENCE_ADAPTER.md) passes its read-only probe. |
| `GET /api/v1/complaints/:id/evidence` | Verified Citizen. Returns permitted completed image metadata for an owned complaint. |
| `GET /api/v1/complaints/:id/evidence/:mediaId` | Verified Citizen. Returns permitted completed metadata for a matching complaint and media ID, or 404. |
| `GET /api/v1/complaints/:id/evidence/:mediaId/download` | Verified Citizen. An authorized managed image is returned as a private WebP attachment once trusted Storage is configured. |

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/v1/health
Invoke-RestMethod http://127.0.0.1:5000/api/v1/ready
```

Success example:

```json
{"success":true,"data":{"status":"ready"},"requestId":"7ed18c23-bcfd-40a5-b952-8417dde382bb"}
```

Failure example with HTTP 503:

```json
{"success":false,"error":{"code":"SERVICE_UNAVAILABLE","message":"Service is temporarily unavailable."},"requestId":"7ed18c23-bcfd-40a5-b952-8417dde382bb"}
```

Express-generated replies carry the same server-generated UUID in `X-Request-ID` and their JSON envelope. HEAD and preflight have no body. Node may reject malformed or timed-out HTTP while receiving it, before the app can add an envelope.

| HTTP status | API code |
| --- | --- |
| 400 | `BAD_REQUEST` |
| 401 | `AUTH_REQUIRED`, `INVALID_AUTHORIZATION_HEADER`, `INVALID_ACCESS_TOKEN`, `TOKEN_EXPIRED`. Includes a Bearer challenge. |
| 403 | `EMAIL_NOT_VERIFIED`, `PROFILE_NOT_AVAILABLE`, `ACCOUNT_RESTRICTED`, `FORBIDDEN` as applicable. |
| 404 | `NOT_FOUND` |
| 409 | `IDEMPOTENCY_CONFLICT` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 415 | `UNSUPPORTED_MEDIA_TYPE` |
| 429 | `RATE_LIMIT_EXCEEDED` |
| 500 | `INTERNAL_SERVER_ERROR` |
| 503 | `SERVICE_UNAVAILABLE`, `AUTH_SERVICE_UNAVAILABLE`, `AUTHORIZATION_SERVICE_UNAVAILABLE` |

`Authorization: Bearer <access-token>` is the supported credential format. The protected context endpoint has a separate 30-requests-per-minute default quota. See [backend authentication](AUTH.md) for dependency semantics and permission details.

## Complaint submissions

Supply `Content-Type: application/json` and `Idempotency-Key` with 16–128 ASCII letters, digits, periods, underscores, tildes or hyphens. Use a fresh key for a new submission and reuse it for an exact retry. A changed payload with an existing key returns 409.

```json
{"title":"Damaged road","description":"A pothole is blocking part of the lane.","category_id":"00000000-0000-4000-8000-000000000332","latitude":23.2599,"longitude":77.4126}
```

Use an actual approved category ID. Title and description allow 120 and 4,000 characters. Coordinates are optional as a pair. Optional `location_address` and `landmark` allow 300 and 200 characters. Unsupported fields are rejected. Text is stored as untrusted plain text and must be rendered safely. Validation and unavailable categories return 400. A missing case uses `COMPLAINT_NOT_FOUND` and a database dependency failure uses `DATABASE_UNAVAILABLE`.

List parameters are `status`, `category_id`, `search`, `from`, `to`, `page`, `limit`, and `sort`. Search is case-insensitive literal title matching, with a maximum of 80 characters and no asterisk. Dates use ISO 8601 timestamps and filter reported time inclusively. Default page size is 20, maximum 50, and maximum offset 5,000. Sort accepts `newest`, `oldest`, or `updated` and uses UUID as the tie-breaker. Offset pages can shift as cases change. See [complaint management](COMPLAINTS.md).

Default browser origins are `http://localhost:5173` and `http://127.0.0.1:5173`. Other origins receive no CORS grant. Requests without an Origin still work. Preflight accepts Content-Type and Authorization for supported methods without browser credentials. The limiter defaults to 120 versioned API requests per source address per 60 seconds and exposes RateLimit, RateLimit-Policy and Retry-After when applicable. Readiness coalesces concurrent probes and caches results for two seconds. Success establishes Auth-gateway connectivity only. Authenticated REST, RPC, Storage and complaint workflows remain pending.
