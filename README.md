# Civic Connect

Group 12 built Civic Connect as an independent academic prototype for reporting and tracking local issues in Bhopal. Citizens submit a photo and location, receive a complaint reference and follow the review history. Administrators compare related reports, assign an internal team and send resolution remarks.

**Scope.** The homepage gallery is illustrative. The application has no government affiliation. An internal assignment does not dispatch a municipal work order.

## Run locally

Use Node.js 24.11 or newer within the 24.x line. From a fresh checkout run both commands in one terminal.

```sh
npm install
npm run dev
```

Installation includes the backend lockfile. The launcher checks dependencies, creates an ignored `server/.env` if missing, and starts the API and Vite. It prefers ports 5000 and 5173 and prints the actual URLs when a port is busy. Open the printed frontend URL. Stop both with Ctrl+C. Use `npm run dev:web` or `npm run dev:server` for a single service.

The tracked `.env.local` contains only the public Supabase URL, browser publishable key and OTP flag. Fresh clones connect to the shared project. Never add passwords or private credentials to this tracked file. The public pages also work without Supabase settings in frontend-only mode.

Sign-in requires an existing account. Automatic photo analysis and private uploads require additional server configuration. See the [local setup guide](docs/LOCAL_SETUP_GUIDE.md) before filing a complaint. Map tiles require internet access.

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
