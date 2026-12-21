# Civic Connect API

## Project progress

- Step 04.11 — [Gemini live verification](AI_LIVE_VERIFICATION.md) is prepared and awaits a server key and project allowance confirmation.

- Steps 04.1–04.10 — [AI advisory integration](AI.md) provides protected backend analysis. Gemini configuration and live verification remain pending.

- Step 03.4 — **IMPLEMENTED — STORAGE CONNECTIVITY VERIFIED — LIVE AUTHENTICATED EVIDENCE TESTING DEFERRED.** See the [evidence implementation](EVIDENCE.md) and [final integration checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md).
- Step 03.5 — [Geospatial Service Integration](GEOSPATIAL.md) is implemented. Live authenticated geospatial and official jurisdiction verification are deferred.
- Step 03.6 — [Department Routing](ROUTING.md) includes read-only APIs and a guarded SQL foundation. Trusted runtime assignment awaits approval and hosted automatic routing remains disabled.
- Steps 03.7–03.9 — [Citizen services](CITIZEN_SERVICES.md) add tracking, in-app notifications, feedback, support and reopening.
- Step 03.10 — See the [integration handoff](BACKEND_INTEGRATION.md), [security report](BACKEND_SECURITY_REPORT.md) and [testing report](BACKEND_TESTING_REPORT.md).

Phase 1, Steps 03.1–03.3 provide a local Express 5 and TypeScript API for Civic Connect, including public health/readiness, a protected identity endpoint and Citizen complaint management. The root React/Vite app and its mock reporting workflow run independently.

## Setup on Windows

Use Node.js 24 LTS, version 24.11 or later within major version 24. Verified with Node.js 24.19.0 and npm 11.17.0. From the repository root in PowerShell:

```powershell
npm.cmd ci
npm.cmd --prefix server ci
npm.cmd run dev:server
```

In another terminal run `npm.cmd run dev` for the frontend. The API binds to `http://127.0.0.1:5000` and the frontend normally uses `http://127.0.0.1:5173`. A free alternative port can be selected with `$env:PORT = '5001'` before starting the backend.

For local development, the backend reads environment variables first, then `server/.env`. If the two backend Supabase values are absent, it deliberately reads only the URL and publishable key from the root `.env.local`. A blank explicitly configured value fails validation. Copy `server/.env.example` to `server/.env` if you want explicit settings, and populate both Supabase values before starting. The root ignore rules cover actual environment files. Production-mode execution requires explicit backend Supabase values and uses no frontend fallback. The starter binds only to loopback hosts.

```powershell
npm.cmd run typecheck:server
npm.cmd run test:server
npm.cmd --prefix server run test:watch
npm.cmd run build:server
npm.cmd run start:server
```

The start command runs the compiled JavaScript. To test production configuration locally, set `$env:NODE_ENV = 'production'` after configuring the two backend Supabase values. A port conflict exits with an actionable message; it does not stop another process.

## Structure

```
server/
  .env.example
  package.json
  package-lock.json
  tsconfig.json
  tsconfig.test.json
  src/
    app.ts
    server.ts
    auth/{authenticate,policies,profile,provider,token,types}.ts
    complaints/{repository,routes,validation}.ts
    evidence/{image,multipart,operations,reconcile,repository,routes,storage,workflow}.ts
    config/{env,supabase}.ts
    middleware/{errors,request-context}.ts
    routes/{auth,health}.ts
    services/readiness.ts
    types/{api.ts,database.types.d.ts}
    utils/logger.ts
  tests/{app,auth,complaints,evidence,evidence-storage,types}.test.ts
  README.md
  API.md
  SECURITY.md
  AUTH.md
  COMPLAINTS.md
  EVIDENCE.md
  EVIDENCE_ADAPTER.md
  EVIDENCE_RECOVERY.md
```

`createApp` wires HTTP middleware and routes without listening. `server.ts` owns the HTTP lifecycle. `config/supabase.ts` creates typed, stateless publishable clients and hosts the separate readiness request. The declaration snapshot is copied from the existing generated schema types so the backend compile never includes the frontend. After the canonical type file is regenerated, refresh the snapshot with `Copy-Item src/lib/database.types.ts server/src/types/database.types.d.ts`. The test suite checks equality.

The locked runtime versions are Express 5.3.0, Supabase JS 2.120.0, CORS 2.8.6, Helmet 8.3.0, Zod 4.6.7, Express Rate Limit 8.7.5 and Pino 10.4.0. Tests use the Node test runner and Supertest 7.3.2. Node 24 runs TypeScript source in development with native type stripping. TypeScript 5.9.3 writes JavaScript to `server/dist` for compiled execution. The [npm lockfile](package-lock.json) records the full dependency list.

The server handles SIGINT, SIGTERM and Windows SIGBREAK, stops accepting connections and drains active requests. The default drain window is 10 seconds. An owned child process can request the same shutdown over Node IPC. Fatal exceptions and rejections stop the server and set a failing exit status. The shutdown deadline force-closes remaining connections and exits with failure.

## Verification

- **PASS — LIVE LOCAL API**. Compiled health returned 200, readiness returned 200 and an unknown route returned 404. Verified CORS, security headers and request-ID correlation.
- **PASS — LIVE SUPABASE CONNECTIVITY**. Hosted Auth settings returned the expected JSON shape with the configured publishable key. The probe accessed no application record.
- **PASS — AUTOMATED TEST / SIMULATED AUTHENTICATION AND AUTHORIZATION**. All 47 tests passed, including native Sharp processing and isolated adapter tests with injected transports. The [evidence adapter](EVIDENCE_ADAPTER.md) also passed its read-only hosted connectivity probe.
- **PASS — STATIC VALIDATION / COMPILED RUNTIME**. Backend and frontend TypeScript checks and builds passed. Verified compiled startup, invalid-config exit, bind conflict and graceful shutdown via IPC. Development watch startup also passed.
- **PASS — SIMULATED BROWSER**. Public sections, Auth screens, protected navigation, profile, avatar operations, camera-to-demo-report, complaint tracking, feedback, reopening, notifications, map filter and responsive profile checks passed using simulated account and Storage responses.

See [API.md](API.md) and [SECURITY.md](SECURITY.md). For future frontend integration, `VITE_API_BASE_URL=http://127.0.0.1:5000/api/v1` can be configured when an API consumer exists. Current frontend code makes no request to this backend.

See [backend authentication](AUTH.md) and the [database backend contract](../supabase/BACKEND_CONTRACT.md) for the identity and database boundaries.

