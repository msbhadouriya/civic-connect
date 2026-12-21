# Citizen tracking, notifications and feedback

These endpoints use the verified Citizen's bearer token and apply database authorization. Verified restricted Citizens retain eligible reads. Mutations require an active Citizen. Responses use the v1 envelope, request ID and `Cache-Control: no-store`. The service applies a per-account limit of 60 requests per minute in addition to the global limit.

| Method and path under `/api/v1` | Contract |
| --- | --- |
| `GET /complaints/:id/tracking` | Owner only. Returns current status, safe routing state and reason, permitted department display details, lifecycle timestamps and up to five recent status events. Resolution information uses the existing `resolvedAt` timestamp. |
| `GET /complaints/:id/status-history` | Owner only. Returns `id`, `previousStatus`, `status` and `createdAt` in chronological order with ID tie-breaking. |
| `GET /notifications` | Owner only. Newest first with ID tie-breaking. Optional `unreadOnly=true` filters unread items. |
| `GET /notifications/unread-count` | Returns the caller's exact `unreadCount`. |
| `PATCH /notifications/:id/read` | Marks one owned notification. Missing and withheld IDs return 404. Repeated calls return `affectedCount: 0` and preserve the first read timestamp. |
| `PATCH /notifications/read-all` | Marks the caller's unread rows and returns `affectedCount`. |
| `GET /complaints/:id/feedback` | Owner only. Returns bounded feedback history and reopening flags. |
| `POST /complaints/:id/feedback` | Owner only on the current eligible resolution cycle. Input accepts `rating` from 1 to 5, optional `comments` up to 2,000 characters and optional `resolutionConfirmed`. Equivalent retry returns the same feedback ID. Conflicting feedback returns 409. |
| `GET /complaints/:id/support` | Returns `supportCount` and the caller's `supported` state for an eligible reviewed public case. |
| `POST /complaints/:id/support` | Adds the caller's support and returns the aggregate and own state. |
| `DELETE /complaints/:id/support` | Removes the caller's support and returns the aggregate and own state. |
| `POST /complaints/:id/reopen` | Owner only. Supply a UUID in `Idempotency-Key` and a `reason` of 5 to 1,000 characters. Returns `feedbackId` and the applied operation's `reopened` status. Fetch tracking for current status on a later replay. |

List endpoints accept `limit` from 1 to 100 and `offset` from 0 to 5,000, defaulting to 20 and 0. Each response carries `items`, `count`, `limit` and `offset`. Mark-read and support actions accept no request fields. Invalid payloads return 400. A known owned record can return 403 when the account or current resource is ineligible. Missing and non-owned resources share the same 404 response. Support has the same 404 for private, unreviewed, ineligible and unknown cases.

## Transaction behavior

- Trusted status updates use the private `transition_once` operation, the database state machine and the existing history trigger. The operation takes a server-controlled UUID and an expected status. Successful and stale outcomes replay consistently. Reusing an operation ID with a different payload returns a conflict. A missing complaint returns a safe lookup error. Reopening uses the separate guarded Citizen operation.
- Reopening locks the owned complaint, applies the existing eligibility rules, and stores the operation receipt, feedback, status change, history and notice in one transaction. Keep the same UUID across retries of the same reason. Use a new UUID for a later resolution cycle. The original assignment and evidence are preserved.
- Support writes serialize conflicting operations on the unique citizen/complaint association. Counts represent the database snapshot including the caller's write. Other concurrent transactions can change the aggregate.
- Notifications are inserted in the originating complaint or internal assignment transaction. A private event key deduplicates each history or successful assignment event. Titles and messages use controlled templates. Delivery is in-app, and event generation starts at migration application.
