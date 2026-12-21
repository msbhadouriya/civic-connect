# Geospatial service | Step 03.5

**Implemented. Live authenticated geospatial and official jurisdiction verification are deferred.**

The API uses the verified Citizen's request-scoped Supabase client. It uses the existing WGS 84/PostGIS contract and the sanitized coarse-point index. The geospatial module imports no privileged client or evidence credential. The original distance, exact nearby, private duplicate and raw jurisdiction functions remain restricted to trusted execution.

| Endpoint | Input and output |
| --- | --- |
| `GET /api/v1/geospatial/nearby` | Requires `latitude` and `longitude`. Optional `radiusMeters` defaults to 2,000 and must be positive and at most 10,000. Optional integer `limit` defaults to 50 and caps at 100. Returns IDs, category IDs, approved summaries, active statuses and independently published approximate points. The existing sanitized RPC has no category filter, so the API rejects that argument. |
| `POST /api/v1/geospatial/distance` | Expects `{"origin":{"latitude":0,"longitude":0},"destination":{"latitude":0,"longitude":1}}`. Returns geographic metres on the WGS 84 ellipsoid. Neither case IDs nor other lookup references are accepted. |
| `GET /api/v1/complaints/:id/duplicate-candidates` | Active verified Citizen and owned eligible complaint. Uses stored case category and coordinates. Matches approved, independently coarse-located public cases from the past 30 days within 100 m. Returns up to 20 public identifiers, category IDs and a generic nearby band. Excludes the case itself. `NO_PUBLIC_MATCHES_FOUND` conveys nothing about private matches. Missing coordinates or ineligible lifecycle returns `UNAVAILABLE`. |
| `GET /api/v1/complaints/:id/jurisdiction` | Verified Citizen and owned complaint. Uses stored coordinates and the verified active boundary catalog. Returns `MATCHED` with ID/name for a unique match; `AMBIGUOUS` for overlapping matches; `NOT_FOUND` when the loaded catalog has verified boundaries and none match; `UNAVAILABLE` when coordinates or the verified catalog are missing. No routing or department assignment occurs. |

All routes reject anonymous requests and non-Citizen application roles. Verified restricted Citizens retain the permitted nearby, distance and jurisdiction reads. Owner lookups return the same 404 for missing or inaccessible cases. Coordinates are strict, with latitude from −90 to 90 and longitude from −180 to 180. GET values are parsed as decimals, and JSON coordinates must be numbers. The API rejects duplicate query values and unexpected inputs. It applies 30 requests per Citizen per minute in addition to the global limiter. Dependency calls have bounded deadlines. Database outages return 503. Logs include request IDs and safe error codes without coordinate values, case IDs or tokens.

## SQL and privacy

Migration `20261207000400` adds three narrow authenticated wrappers. It derives identity from the current database Auth subject, checks verified Citizen status, and checks ownership for both case-dependent functions. The duplicate wrapper checks active account status. Raw internal function grants are preserved. No table policies, private Storage buckets, or earlier migrations changed. The sanitized existing nearby RPC remains unchanged. Its membership and order use only approved coarse points. The candidate wrapper also computes proximity and order solely from those approved candidate points. The owner supplies no arbitrary candidate search center or radius. No exact candidate distances, counts of hidden cases, raw boundaries, coordinates from other cases, or administrative fields are returned.

## Verification and handoff

Real PostGIS rollback assertions passed for about 111,319.49 m for one equatorial longitude degree, zero for identical points and an antimeridian case at 80° latitude. Synthetic verified boundaries exercised boundary-edge inclusion, unmatched points and overlap. They were rolled back. The hosted catalog still contains all three GiST indexes. An empty-table nearby plan selected a sequential scan and reported 0.094 ms of execution. This sample does not establish production performance.

All 54 backend tests, eight rollback-only SQL suites, anonymous Supabase probes, type checks and both builds passed. The compiled runtime denied anonymous and invalid credentials, verified its existing evidence adapter and shut down cleanly. The browser smoke passed for public screens and the protected map entry. The linked project has zero verified accounts and zero verified boundaries.

The browser prototype still runs its pre-submission mock checks. The new ownership-scoped endpoints need a persisted case ID. A future frontend integration needs an explicit pre-submission contract or a post-submission flow. Step 03.6 should require a unique verified jurisdiction match and an approved mapping from category and jurisdiction to department. Route ambiguous, unmatched and unavailable results for separate review. Keep automated assignment disabled until official reference data, live authenticated testing and representative plans are verified. A geographic match does not constitute government acceptance.

Added the geospatial route module, backend tests, guarded SQL migration and rollback-only suite. Updated app wiring, both generated database type files, the regression runner and anonymous probes, and the API, progress, database and integration documentation.
See [AI duplicate assessment](AI_DUPLICATE_DETECTION.md) for the bounded public candidate projection.
