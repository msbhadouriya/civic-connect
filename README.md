# Civic Connect

Group 12 built Civic Connect as an independent academic prototype for reporting and tracking local issues in Bhopal. Citizens submit a photo and location, receive a complaint reference and follow the review history. Administrators compare related reports, assign an internal team and send resolution remarks.

**Scope.** The homepage gallery is illustrative. The application has no government affiliation. An internal assignment does not dispatch a municipal work order.

## Run locally

For a public preview after cloning, run `npm ci` and `npm run dev` from the repository root. Open the local URL printed by Vite. Home, About and the public map work without environment files. Map tiles require internet access.

The tracked `.env.local` contains only the public Supabase URL, browser publishable key and OTP flag. Fresh clones connect to the shared project. Never add passwords or private credentials to this tracked file. For a different project, override the public settings in an ignored `.env.development.local` and restart Vite. Citizen API calls also require the backend below.

Use Node.js 24.11 or later in the 24.x line, npm and a configured Supabase project. Follow the [installation and configuration guide](docs/LOCAL_SETUP_GUIDE.md) before starting the servers. Run these commands from the repository root in separate PowerShell terminals.

```powershell
npm.cmd run dev:server
```

```powershell
npm.cmd run dev -- --host 127.0.0.1 --strictPort
```

| Destination | Access |
| --- | --- |
| [Home](http://127.0.0.1:5173/) and [Maps](http://127.0.0.1:5173/#/citizen/map) | Public. Guests see the basemap. |
| [Report Issue](http://127.0.0.1:5173/#/citizen/report) and [My Complaints](http://127.0.0.1:5173/#/citizen/explore/mine) | Active citizen account |
| [Admin register](http://127.0.0.1:5173/#/admin/complaints) | Active administrator account |
| [API readiness](http://127.0.0.1:5000/api/v1/ready) | Local dependency check |

## Code and data

- `src/` contains the React 19 and TypeScript client, the reporting wizard, Leaflet maps and administrator workspace. Vite builds the client.
- `server/` contains the Node.js and Express API, authorization, image processing, optional Gemini analysis and automated tests.
- `supabase/` contains PostgreSQL and PostGIS migrations, row-level access controls, review functions and SQL tests.
- `docs/submission/` contains the current submission files. [Archived materials](docs/archive/) preserve earlier previews and presentation drafts.

## Handoff

[Project report](docs/submission/Civic-Connect.pdf) · [Editable Word report](docs/submission/Civic-Connect.docx) · [Presentation](docs/submission/Civic-Connect.pptx)

[Architecture specification](docs/Civic-Connect-Architecture.md) · [Printable specification](docs/Civic-Connect-Architecture.pdf) · [API reference](server/API.md) · [Database schema](supabase/SCHEMA.md)

[Integration history](docs/FINAL_PROJECT_REPORT.md) · [Integration checklist](supabase/FINAL_INTEGRATION_CHECKLIST.md) · [Earlier presentation walkthrough](docs/PRESENTATION_WALKTHROUGH.md) · [Development design preview](docs/admin/README.md)

## Verification

Run the following from the repository root after installing dependencies. These checks do not require a live Gemini request or a hosted complaint submission.

```powershell
.\node_modules\.bin\tsc.cmd --noEmit
npm.cmd run typecheck:server
npm.cmd run test:server
npm.cmd run build
npm.cmd run build:server
```

The source repository excludes local credentials, dependencies, build output and hosted records. A Git backup covers source history. It cannot restore Supabase accounts, database rows or private photos.
