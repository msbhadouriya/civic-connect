# Civic Connect database | Phase 1, Step 02.2

The application schema is in `public` on the linked MINOR PROJECT Supabase Cloud project (`kvkucyelmhucimsklnrl`). The Citizen Frontend continues using its local mock services.

| Table | Purpose |
| --- | --- |
| `profiles` | Auth-linked identity, contact and location preferences, citizen/admin role |
| `complaint_categories` | Configurable reporting categories |
| `jurisdictions` | Municipality or ward hierarchy, optional verified multipolygon boundaries and provenance |
| `departments` | Jurisdiction-specific routing directory with nullable official contacts |
| `complaints` | Report owner, location, internal number, assignment, priority and status |
| `complaint_media` | Evidence metadata and storage paths |
| `complaint_status_history` | Append-only report transitions |
| `notifications` | Recipient-specific messages and read state |
| `feedback` | Owner feedback and reopen requests, with multiple entries per complaint |
| `complaint_supports` | One support per citizen and complaint |
| `ai_analysis_logs` | Future analysis results and processing metadata |

## Entity relationship diagram

```mermaid
erDiagram
  profiles {
    uuid id PK
    float preferred_latitude
    float preferred_longitude
    geography preferred_location "Generated private WGS 84 point"
  }
  complaints {
    uuid id PK
    float latitude
    float longitude
    geography location "Generated WGS 84 point"
  }
  jurisdictions {
    uuid id PK
    uuid parent_jurisdiction_id FK
    geometry boundary "Optional WGS 84 multipolygon"
    text boundary_verification_status
  }
  authUsers ||--o| profiles : "has profile"
  profiles ||--o{ complaints : reports
  complaintCategories ||--o{ complaints : classifies
  complaintCategories o|--o{ aiAnalysisLogs : "detected category"
  jurisdictions o|--o{ jurisdictions : "parent of"
  jurisdictions ||--o{ departments : governs
  jurisdictions o|--o{ complaints : contains
  departments o|--o{ complaints : assigned
  complaints o|--o{ complaints : "original of duplicate"
  complaints ||--o{ complaintMedia : documents
  profiles ||--o{ complaintMedia : uploads
  complaints ||--o{ complaintStatusHistory : tracks
  profiles o|--o{ complaintStatusHistory : "change actor"
  profiles ||--o{ notifications : receives
  complaints o|--o{ notifications : references
  complaints ||--o{ feedback : collects
  profiles ||--o{ feedback : writes
  complaints ||--o{ complaintSupports : receives
  profiles ||--o{ complaintSupports : supports
  complaints ||--o{ aiAnalysisLogs : analyzes
```

## Constraints and indexes

- UUID primary keys and restrictive foreign keys preserve complaints and audit records. The profile primary key is also its Auth foreign key. Existing Auth users are outside the signup trigger's insert path.
- Complaint number and category slug are unique. A numbering sequence assigns internal `CC-<number>` identifiers. Sequence gaps are expected.
- Composite foreign keys enforce matching department and jurisdiction and require the feedback author to own the complaint. A separate composite unique constraint prevents repeat support.
- Status, priority, role, account state, routing, verification, evidence type and analysis state use enums. Checks cover coordinate pairs and ranges, positive-domain values, feedback ratings, chronology, read-state consistency and direct self-reference prevention.
- Indexes support complaint owner/status plus reporting date, category, routing and junction lookups, date ordering, notification inboxes, timelines, evidence, feedback, support and analysis. Existing unique indexes support support-by-complaint and department codes within a jurisdiction.
- Numeric coordinate pairs generate WGS 84 points for complaints and profiles. Verified jurisdiction boundaries use multipolygons. GiST indexes cover complaint locations and verified active boundaries. See [geospatial implementation](GEOSPATIAL.md).

## Functions, triggers and security

New complaints start as submitted. Submitted can become pending, in progress or rejected. Pending and reopened can become in progress or rejected, and reopened can also return to pending. In progress can become resolved or rejected. Resolved can become reopened. Rejected is terminal. The status validator manages the current resolution timestamp and prevents owner or number reassignment. The audit trigger records the initial and subsequent statuses, using a known profile actor when available. The timeline trigger blocks mutations and truncation of existing history.

The profile bootstrap trigger assigns the database's citizen default when Auth inserts a user. User metadata does not choose a database role. Update triggers refresh timestamps for mutable records. Trigger functions use an empty search path and explicit execution revocations. The history and profile bootstrap functions run with elevated database privileges only through their triggers.

All 11 tables have RLS. Step 02.6 grants verified callers scoped reads and guarded operations while keeping raw geospatial queries restricted to trusted roles. A public flag alone grants no access. The [database security contract](SECURITY.md) describes column grants, account restrictions and publication requirements.

## Remote operation and verification

Use the linked project CLI context. These commands access the hosted database and leave the development seeds out.

```powershell
npx supabase migration list --remote
npx supabase db push --remote --dry-run --skip-vault
npx supabase db push --remote --skip-vault
npx supabase db query --remote --file supabase/tests/schema_smoke.sql --yes
npx supabase gen types --remote --schema public
```

`seed.sql` is development-only and contains the five existing frontend categories and clearly fictional jurisdiction and department examples. It contains no users or complaints. The smoke test uses a PostgreSQL subtransaction that rolls back all fixtures and uses an explicit test number to leave the complaint sequence untouched.

The AI receipts migration adds `civic_private.ai_receipts` and an owner-only receipt function. The existing public AI log schema and browser grants continue to enforce the existing isolation boundary.
