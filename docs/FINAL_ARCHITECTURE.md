# Civic Connect architecture

The browser obtains and refreshes its Supabase session through the existing auth SDK. The Express API validates the session and account, then uses scoped database operations. Complaint creation and private evidence finalization are separate operations. The evidence adapter is scoped to the approved evidence buckets. Status history and notifications originate in PostgreSQL. Optional Gemini analysis goes through the Express adapter after consent and remains disabled for general Citizen use.

## Data flow

```mermaid
flowchart LR
  citizen["Citizen"] --> web["React Citizen pages"]
  web <-->|"Sign in and refresh"| auth["Supabase Auth"]
  web <-->|"Bearer token and responses"| api["Express API"]
  api --> auth
  api <-->|"Owner-scoped records"| db["PostgreSQL and RLS"]
  db --> geo["PostGIS public candidates and jurisdiction"]
  db --> timeline["Status history and in-app notifications"]
  api <-->|"Scoped evidence writes and downloads"| storage["Private Supabase Storage"]
  api -.->|"Optional consent and sanitized photo"| gemini["Gemini advisory image analysis"]
```

## Entity relationships

The core relationship view names actual tables and their foreign-key columns. Department membership on a complaint is a composite relationship with jurisdiction. Feedback ownership references the complaint and its Citizen together.

```mermaid
erDiagram
  profiles ||--o{ complaints : citizenId
  complaint_categories ||--o{ complaints : categoryId
  jurisdictions ||--o{ departments : jurisdictionId
  jurisdictions o|--o{ complaints : jurisdictionId
  departments o|--o{ complaints : departmentAndJurisdiction
  complaints ||--o{ complaint_media : complaintId
  profiles ||--o{ complaint_media : uploadedBy
  complaints ||--o{ complaint_status_history : complaintId
  profiles o|--o{ complaint_status_history : changedBy
  profiles ||--o{ notifications : userId
  complaints o|--o{ notifications : complaintId
  complaints ||--o{ feedback : complaintAndCitizen
  profiles ||--o{ feedback : citizenId
  complaints ||--o{ complaint_supports : complaintId
  profiles ||--o{ complaint_supports : citizenId
  complaints ||--o{ ai_analysis_logs : complaintId
  complaint_categories o|--o{ ai_analysis_logs : detectedCategory
  ai_analysis_logs ||--o| ai_receipts : analysisId
```

See the [actual schema and private supporting entities](../supabase/SCHEMA.md), [evidence reservation contract](../server/EVIDENCE.md) and [routing contract](../server/ROUTING.md).
