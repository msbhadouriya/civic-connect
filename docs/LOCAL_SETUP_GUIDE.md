# Civic Connect installation and local setup

Use this guide for a new Windows checkout or a restored source archive. Start in the directory containing the root `package.json`. Existing installations can skip directly to starting the servers.

## 1. Install prerequisites and packages

Install Git and Node.js 24.x with npm. The backend requires Node.js 24.11.0 or newer within the 24.x line. Use a current browser with camera and geolocation support.

```powershell
git clone https://github.com/msbhadouriya/civic-connect.git
Set-Location -LiteralPath .\civic-connect
node --version
npm.cmd --version
npm.cmd install
```

Cloning requires repository access. If you already extracted a source archive, skip the first two commands. Both package directories have lockfiles. Stop local servers before reinstalling dependencies in an existing checkout.

## 2. Prepare local settings

For the shared project, the tracked frontend settings are sufficient for the base development server. The first launch creates the ignored backend file. To configure it before launching, run the following once.

```powershell
if (!(Test-Path -LiteralPath server/.env)) { Copy-Item -LiteralPath server/.env.example -Destination server/.env }
```

| File | Settings |
| --- | --- |
| `.env.local` | Already tracked with the public URL and browser key. Use .env.development.local for local overrides. Use `VITE_API_BASE_URL=http://127.0.0.1:5000/api/v1`. |
| `server/.env` | In development leave both Supabase fields blank to inherit .env.local or set both explicitly for another project. Preserve the example origins, port and API prefix for local use. Environment variables provided by the shell override file settings. |
| Private evidence | For full submission and download, configure the dedicated server-only `SUPABASE_EVIDENCE_SECRET_KEY` and set `EVIDENCE_STORAGE_ENABLED=true`. With storage disabled, evidence operations cannot complete. |
| Optional image analysis | Automatic report scanning requires these settings. For approved analysis, configure `GEMINI_MODEL` and `GEMINI_API_KEY` on the server, set `AI_ENABLED=true` and set `AI_DATA_HANDLING_APPROVED=true` only after processing is authorized. |
| Automatic analysis | `AI_LOCAL_AUTOMATIC_ANALYSIS=true` applies only in development with approved analysis. The automatic scan cannot advance without approval. Keep `AI_LIVE_TEST_ENABLED=false` during normal use. Live model calls may consume quota. |

On another trusted machine, securely provision the authorized `server/.env` once. The current model is `gemini-3.5-flash-lite`. Private keys are never included in a clone. No database password or SMTP password is required by the application. All `VITE_` values are browser-visible. Never put privileged credentials in them. Do not paste secrets into chat, commits, presentation slides or logs. Restart both services after changing configuration.

## 3. Connect to Supabase

The existing project uses Supabase Cloud. Running the app against an already provisioned project requires neither Docker nor a CLI login. Confirm the project has the application schema, active categories, private evidence buckets and authorized accounts. The repository does not include user data.

For a new authorized environment, a maintainer can use the installed CLI to inspect the target and review pending changes. Replace the example project reference first.

```powershell
.\node_modules\.bin\supabase.cmd login
.\node_modules\.bin\supabase.cmd link --project-ref YOUR_PROJECT_REF
.\node_modules\.bin\supabase.cmd migration list --remote
.\node_modules\.bin\supabase.cmd db push --remote --dry-run
```

Review the target, migration SQL and recovery plan before applying changes. Use `db push --remote` only for an approved migration operation. Do not reset a shared database. For an authorized evidence connectivity check, run `npm.cmd --prefix server run evidence:reconcile -- --probe`. This does not prove a signed-in upload or download.

## 4. Start and verify

Run `npm.cmd run dev` at the repository root. The launcher checks the backend lockfile, selects available loopback ports, and passes matching API and CORS settings to the services. Use the terminal URLs when the default ports below are occupied. OAuth redirects require an allowed Supabase origin. Use the default port 5173 for the existing redirect configuration.

Open [Home](http://127.0.0.1:5173/). Check the API in a second terminal.

```powershell
Invoke-RestMethod http://127.0.0.1:5000/api/v1/health
Invoke-RestMethod http://127.0.0.1:5000/api/v1/ready
```

Health checks the process. Readiness checks dependencies. Neither endpoint confirms model availability. Use Ctrl+C in each server terminal to stop it. For compilation and regression commands, see [README](../README.md#verification).

## 5. Demonstrate the workflow

1. Sign in with an active citizen account. Follow the configured provider’s confirmation requirements. No shared password ships with the project.
2. Open [Report Issue](http://127.0.0.1:5173/#/citizen/report). Use an authorized, non-sensitive JPEG, PNG or WebP up to 5 MiB. Submit the photo and review the editable fields. An unrelated result returns to capture. GPS can be entered manually.
3. Authorize submission only when a test record is intended. Record the reference and confirm that the private photo appears under My Complaints.
4. Open [All Complaints](http://127.0.0.1:5173/#/admin/complaints) in a separate browser profile. Use an authorized account with the active admin role. Search for the test reference, verify it, enter an internal department, start work and record meaningful resolution remarks.
5. Check the citizen notification and reopen the detail view. The badge and open notification list poll every 30 seconds. Keep unrelated real complaints unchanged.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Client cannot reach API | Confirm port 5000, the browser origin in `FRONTEND_ORIGINS` and the full API base URL. |
| Login or recovery fails | Confirm project identity, account status and allowed callback origins. Google login requires separate provider configuration. |
| Camera unavailable | Use loopback or HTTPS, check browser permissions, or choose a file. |
| Complaint saved but upload failed | Check evidence configuration and retry the same upload against the saved reference. |
| Empty community feed | The switch hides without eligible published reports. Personal reports remain under Explore Issues. |
| Admin access denied | A maintainer must verify the active role in the correct project. A normal citizen login cannot grant this role. |

## Restoring source backups

A ZIP contains the committed files at one point in time. A Git bundle contains the saved branch history. In a new directory, run `git clone -b main PATH_TO_BUNDLE civic-connect-restored` to restore that history. The restored clone initially points to the bundle. Verify its remote before pushing. Install both dependency sets and restore credentials separately through an authorized secure channel.
