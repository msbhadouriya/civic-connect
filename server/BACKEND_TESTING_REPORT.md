# Backend verification

| Check | Result |
| --- | --- |
| Backend HTTP and adapter suite | 67 passed using injected transports and synthetic fixtures |
| Linked database SQL regression | 10 rollback-only suites passed, including lifecycle, notices, feedback, support and reopening |
| Linked anonymous access checks | Private table and guarded RPC denials verified. Signed upload requests denied across all four buckets. Download/sign probes targeted nonexistent objects. |
| Backend type check and production build | Passed |
| Frontend type check and production build | Passed |
| Compiled API runtime | Health and readiness returned 200. New protected routes returned 401 without authentication. CORS preflight and graceful shutdown passed. Evidence connectivity verified at startup. |
| Headless Chrome | 1440px and 390px landing pages loaded and the Citizen notifications deep link redirected to sign-in. No uncaught JavaScript exceptions or console errors. |
| Database query plans | Non-executing `EXPLAIN` on the empty linked dataset. The planner used indexes for evidence lookup, the category filter in duplicate screening, department mapping, routing history and support lookup. It chose sequential scans for other empty relations, including complaint and notification reads. |

The linked project has zero verified accounts, active categories, complaints, departments, verified boundaries, routing mappings, notifications and Storage objects. SQL test records were rolled back. The index catalog includes recipient/read/date, complaint/history/date and private retry keys. Representative query and spatial performance remains pending. Independent database races require an isolated database with two available connections and approved fixtures. The local Docker engine was unavailable.

For the final concurrency run, use distinct connections with a start barrier and bounded lock and statement timeouts. Race identical and different lifecycle operation IDs, reopening in one resolution cycle, same-user support changes, different-user support changes, notification read-all versus event insertion, assignment versus reference changes and evidence reservation/recovery. Assert exact final table, history and notice counts and document observed transient failures. Use the [existing isolated complaint procedure](../supabase/tests/COMPLAINT_CONCURRENCY.md).
