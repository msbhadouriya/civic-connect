# Backend integration handoff

Phase 1 now has three additional protected AI routes. See the [AI API](AI_API.md) and [frontend handoff](AI_FRONTEND_INTEGRATION.md) for scope and deferred verification.

**Backend implementation reached Step 03.10. Trusted runtime execution remains partially blocked.**

The v1 API has 30 explicit handlers across readiness, identity, complaints, evidence, geospatial reads, routing reads, tracking, in-app notifications, feedback, support and reopening. [API reference](API.md) · [Citizen services](CITIZEN_SERVICES.md)

| Step | Verified scope | Remaining prerequisite |
| --- | --- | --- |
| 03.6.1 | Isolated fail-closed routing adapter, simulated capability checks and database assignment rollback regression | Approved least-privilege runtime identity and live capability verification |
| 03.6.2 | Linked project grants and activation reviewed | Credential configuration deferred |
| 03.7 | Tracking and history endpoints; private, transactional and replay-safe lifecycle operation | Approved lifecycle runtime identity, live Citizen checks and two-session race testing |
| 03.8 | In-app notification API and transactional event generation | Live authorized read and mark-read checks |
| 03.9 | Feedback, support and reopening APIs and database safeguards | Live authorized Citizen and independent concurrency checks |
| 03.10 | Build, simulated HTTP, linked rollback, anonymous access, local runtime and browser checks | [Final integration checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md) |

## Consumer boundaries

Use the current verified access token for Citizen API calls. Preserve immutable operation IDs on retries and render empty or pending states when official reference data is absent. Treat internal assignment as an internal application state. Use request IDs for support and avoid persisting authorization or private evidence data in diagnostics.

## Future AI handoff

Any later AI integration needs a separately reviewed scope and identity. Processing should be asynchronous and tied to an authorized complaint and evidence operation. Limit inputs, retention, access and logs to the approved data contract. Keep model output advisory and validate it before any trusted workflow consumes it. The existing evidence and routing boundaries govern access and mutation. Obtain approval before sending any material to an external service.
