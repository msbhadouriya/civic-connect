# AI test report

The automated tests use synthetic image bytes and injected provider responses. They cover authorization, consent, metadata stripping, type mismatch, advisory schema, category allowlisting, quality flags, timeout, retry, quota and candidate access. The rollback-only SQL suite covers private grants, active ownership and receipt replay and conflict behavior. Live Gemini and verified Citizen requests are deferred. Re-run evaluation with an approved non-sensitive civic image, an unrelated image and a low-quality image and record model, latency and response validity. This smoke evaluation cannot establish accuracy across civic categories, devices or conditions.

| Verification | Result |
| --- | --- |
| Backend | 73 automated tests passed, including six focused AI tests and mocked Gemini SDK transport verification |
| Linked Supabase | 14 migrations in sync and 11 rollback-only suites passed |
| Anonymous access | Existing Supabase checks passed. All three AI endpoints denied anonymous requests in the compiled API. |
| TypeScript and production builds | Frontend and backend passed |
| Runtime | Health and readiness returned 200. Existing evidence Storage connectivity and graceful shutdown passed. |
| Browser | Chrome at 1440px and 390px rendered the landing page and redirected unauthenticated reporting to sign-in, with zero JavaScript exceptions or console errors. |
| Gemini | Probe correctly deferred. No live provider call or billable verification ran. |
