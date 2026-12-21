# Civic Connect geospatial foundation | Step 02.5

Migration `20261206000400` was dry-run, applied and verified on MINOR PROJECT (`kvkucyelmhucimsklnrl`). The hosted catalog reports PostGIS 3.3.7 in the existing `extensions` schema, PostgreSQL 17.12, and zero imported boundaries. The migration preserves Auth, profile grants, Storage policies, previous migrations, and the Citizen Frontend.

Step 03.5 adds three guarded citizen wrappers over the hosted foundation and wires the existing sanitized nearby RPC to the API. See the [geospatial service contract](../server/GEOSPATIAL.md).

## Spatial model

| Field | Type | Source and indexing |
| --- | --- | --- |
| `complaints.location` | `extensions.geography(Point,4326)` | Stored generated from longitude and latitude. Partial GiST index covers non-null points. |
| `profiles.preferred_location` | `extensions.geography(Point,4326)` | Stored generated from the private preferred coordinate pair. No index because the app does not search across citizens. |
| `jurisdictions.boundary` | `extensions.geometry(MultiPolygon,4326)` | Optional. Partial GiST index covers verified, active, non-null boundaries. |

The existing numeric coordinate pairs remain authoritative. Generation calculates a point as longitude first, latitude second. Existing constraints allow two missing values and valid zeroes, and reject half-null pairs, out-of-range values, NaN and infinity. Changing a numeric pair recomputes the point automatically. Existing valid records would also receive their derived points automatically. No source coordinates were fabricated.

Supabase emits `unknown` for raw PostGIS fields. `src/lib/geospatial.types.ts` defines application-level WGS 84 GeoJSON interchange shapes for use after explicit conversion and validation. It makes no assumption about how the Data API serializes native spatial values.

## Trusted query interface

| Function | Behavior and limits |
| --- | --- |
| `calculate_distance_meters` | WGS 84 spheroid distance. A fully missing pair returns null. An incomplete, nonfinite, or out-of-range pair raises an argument error. Divide metres by 1,000 for kilometres. |
| `find_nearby_complaints` | Public, spatially located complaints in submitted, pending, in-progress or reopened status. Uses `ST_DWithin` before spheroid distance, with category/status filters, deterministic distance and UUID ordering, and offset pagination. Radius defaults to 2,000 m and is capped at 10,000 m. Limit defaults to 50 and caps at 100, with offsets capped at 10,000. Suggested UI radii are 1,000, 2,000, 5,000 and 10,000 m. |
| `find_duplicate_candidates` | Trusted-only same-category proximity checks for active complaints, including private candidates. Defaults to 100 m and 20 results, caps at 500 m and 100 results. Excludes the supplied complaint ID and defaults to the past 30 days with a maximum 366-day window. Orders by distance, latest reporting time and UUID. Returns candidates only and never sets `duplicate_of`. |
| `identify_jurisdiction` | Uses boundary-inclusive `ST_Covers` on active, verified polygons. Optional type filter. Returns up to 100 matches in deepest hierarchy first order, then type, name and UUID. Traversal is cycle-safe and capped at 64 ancestors. Overlaps remain explicit for the routing layer to resolve. |

The trusted nearby projection includes ID, category, status, approximate coordinates rounded to three decimal places, and measured distance. It omits titles, descriptions, owner information, exact coordinates and evidence. Step 02.6 adds a separate citizen-facing nearby RPC that searches independently approved coarse points and omits distances. See the [database security contract](SECURITY.md).

These functions and their point helper use invoker privileges and an empty search path. Explicit grants allow the trusted `service_role` and deny `PUBLIC`, `anon` and `authenticated`. The functions introduce no RLS bypass. A service account retains its existing Supabase privileges, so use the service key only in trusted backend code and enforce caller-specific authorization before exposing results. No function returns preferred profile locations.

## Boundary intake and routing

A verified boundary requires source, version, license, original CRS, import time and verification time. Source URL can be captured when available. The database rejects invalid, empty and out-of-range multipolygons and enforces the SRID and type. A record may remain unverified with no geometry. No verified official dataset was supplied and no boundaries were imported.

1. Obtain authoritative GeoJSON, GeoPackage, or a full Shapefile bundle with its CRS metadata and documented rights. Record dataset source, source URL, license, version, import date, and original CRS.
2. Stage the dataset for review. Verify its CRS, transform correctly to EPSG:4326, and normalize valid polygons with `ST_Multi`. Assigning SRID 4326 without transforming coordinates is insufficient.
3. Check topology, empty or invalid rings, unexpected extents, holes, multipart components, overlaps and parent links. Split antimeridian-crossing data deliberately for planar geometry predicates. Review and record any repairs before acceptance.
4. Match jurisdiction records against authoritative identifiers. Set verification status and timestamp only after a reviewer confirms provenance and geometry. Use `ST_Area(boundary::geography)` for square metres or divide by 1,000,000 for square kilometres, where appropriate.
5. Validate known points and edge cases before routing. Return no verified match outside covered areas. Resolve ambiguous overlaps with verified routing rules before assigning a department.

Departments already reference jurisdictions, and complaints enforce consistency between assigned department and jurisdiction. The schema currently has no verified category-to-department responsibility mapping. A later backend should add or obtain that mapping with provenance. Filter active departments by verified jurisdiction and category responsibility before making a recommendation.

## Future analytics

Spatial analytics can use bounded radius or extent filters with date/category limits, then aggregate into an approved projected metre-based grid or by assigned jurisdiction. Use assignment IDs where available to avoid double counting overlapping polygons. Location and reporting timestamps support density and trends. Status history and department assignment support resolution timing and workload. Apply minimum group counts before publishing aggregates and keep private point-level data and citizen identities out of analytics responses. No aggregate endpoint or materialized view was needed at current data volume.

## Verification and files

Run `npx supabase migration list --remote` and `npx supabase db query --remote --file supabase/tests/geospatial_smoke.sql --yes` on the authorized project. The smoke test rolls back synthetic users, complaints and polygons and does not consume complaint numbers. It checks coordinate constraints and synchronization, distance tolerances, nearby radius and pagination, duplicate filters, verified boundary inclusion and overlaps, authorization, and index eligibility. `EXPLAIN` with sequential scans discouraged verified both spatial predicates can use GiST on the fixtures. This is not a production-scale benchmark.

The live rollback-only database suite passed. TypeScript and the production build passed. Edge regression checks used simulated Auth and Storage responses and covered desktop, tablet and mobile layouts, public sections, protected navigation, profile editing and avatars, camera-to-local-report submission, complaint list, map filtering and notifications. The browser made no calls to the new geospatial functions and reported no JavaScript exceptions. Prior live Auth and authenticated Storage checks remain deferred.

Files added: `supabase/migrations/20261206000400_civic_postgis_setup.sql`, `supabase/tests/geospatial_smoke.sql`, `supabase/GEOSPATIAL.md`, `src/lib/geospatial.types.ts`.

Files updated: `src/lib/database.types.ts` from remote type generation, and `supabase/SCHEMA.md` including the ERD.

References: [Supabase PostGIS](https://supabase.com/docs/guides/database/extensions/postgis) · [PostGIS ST_Covers](https://www.postgis.net/docs/ST_Covers.html)
