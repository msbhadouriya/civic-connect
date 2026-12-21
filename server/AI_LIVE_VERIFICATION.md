# Step 04.11 Gemini verification

## Milestones

| Step | Outcome |
| --- | --- |
| 04.11.1 | The server key is saved. The exact key was absent from checked frontend environment files, the server example and the frontend bundle. The environment ignore rule was inspected. Git tracking could not be verified because this workspace lacks Git metadata. |
| 04.11.2 | The saved key returned HTTP 200 for `gemini-3.5-flash-lite` metadata. The model listed `generateContent`. The owner confirmed the free tier with quota available. Google Gen AI SDK 3.7.0 remains installed. |
| 04.11.3 | Live synthetic connectivity passed. The returned model matched the configured model and the structured response passed application validation. |
| 04.11.4 | All five additional synthetic fixtures were attempted. Four returned valid structured advisories. A transient error left the non-civic fixture without a response. Authenticated Citizen testing remains deferred. |
| 04.11.5 | 73 backend tests and 11 linked rollback-only SQL suites passed. Both TypeScript checks and production builds passed. The compiled API passed health, readiness, evidence connectivity and anonymous AI denial. Chrome passed at 1440px and 390px. |

Google documentation was reviewed on 8 December 2026. The stable model supports images and structured output. Standard free tier input and output are listed as free. Standard paid rates are USD 0.30 per million input tokens and USD 2.50 per million output tokens including thinking. Project quotas and tier are shown in AI Studio and remain unverified for Civic Connect. [Model](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite) · [Pricing](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) · [Rate limits](https://aistudio.google.com/docs/rate-limits) · [Deprecations](https://aistudio.google.com/docs/deprecations)

## Live run

Confirm the saved key's project tier and remaining allowance in [AI Studio](https://aistudio.google.com/projects). Model metadata validates the listing and consumes no generation attempt. It does not establish billing eligibility. Google's unpaid terms permit product-improvement use and human review of submitted content. Verification is limited to synthetic fixtures without sensitive or personal information. Paid processing and retention terms differ. [Gemini API terms](https://aistudio.google.com/docs/terms)

Retain `AI_ENABLED=false`. Set the data-handling and live-test flags only for the authorized synthetic run. The probe executes once and prints safe usage fields if supplied. The fixture command accepts one of `road`, `sanitation`, `non-civic`, `low-quality` or `recapture`. Add `--prepare` before a fixture name to exercise preprocessing locally without contacting Gemini.

```powershell
npm.cmd --prefix server run ai:probe
npm.cmd --prefix server run ai:test:live -- road
```

## Live results

Each fixture is a locally generated drawing. All successful responses reported `gemini-3.5-flash-lite` and passed the application schema. Times are milliseconds. Token counts are provider-reported input/output/total.

| Fixture | Input/processed bytes | Prep/provider/total ms | Tokens | Observed result |
| --- | ---: | ---: | ---: | --- |
| Connectivity | 4,027 / 332 | 55 / 3,377 / 3,431 | 1,194 / 146 / 1,340 | Featureless gray image. No issue and inadequate visual context. |
| Road | 10,055 / 2,428 | 24 / 4,085 / 4,109 | 1,194 / 158 / 1,352 | The first attempt returned a transient error. The reserved retry returned a valid result and flagged synthetic-looking cues. |
| Sanitation | 8,733 / 1,958 | 24 / 2,381 / 2,406 | 1,194 / 128 / 1,322 | Treated as an abstract graphic without a visible civic issue. |
| Non-civic | 6,058 / 1,130 | Unavailable | Unavailable | Transient provider error. No structured response. The reserved retry had already been used. |
| Low quality | 6,328 / 630 | 21 / 2,360 / 2,381 | 1,194 / 162 / 1,356 | Gemini flagged low light and limited context. Sharp flagged `VERY_DARK`. |
| Recapture | 10,907 / 2,846 | 23 / 3,422 / 3,445 | 1,194 / 147 / 1,341 | Synthetic-looking cues reported. Authenticity remained inconclusive. |

Step 04.11 used seven of eight generation attempts. Five succeeded and two returned transient errors. The reserved retry passed for the road fixture. Step 05 used the remaining attempt for the non-civic fixture and passed. Gemini reported geometric shapes and no visible civic issue. The response passed application validation. It used 1,194 input and 131 output tokens, with 69 ms preprocessing, 1,657 ms provider latency and 1,726 ms total duration.

Across both steps, six of eight attempts succeeded. Successful calls reported 7,164 input, 872 output and 8,036 combined tokens. Failed-call usage and latency were unavailable. The model metadata request was separate. The drawings did not establish positive real-world civic issue detection, generated title or description quality, severity accuracy, approved category selection or visual duplicate comparison. All successful advisories preserved manual fallback. The authorized budget is exhausted.

Guests and real Citizen image uploads remain outside this verification. Private candidate comparison requires an approved access workflow. Private AI receipt writes require a separately approved narrow identity. Restore `AI_LIVE_TEST_ENABLED=false` after verification. Keep general Citizen processing disabled until the [privacy](AI_PRIVACY.md), authorization and [frontend](AI_FRONTEND_INTEGRATION.md) requirements are met.

## Regression and handoff

Six local fixture preparations passed. Issue detection, observations, category, generated text, severity, authenticity clues and manual fallback also have simulated test coverage. The hosted catalogue has no active categories, and one verified account exists. Account ownership and permission to use it for testing were not established. The project has no complaints, AI receipts or Storage objects. All four buckets remain private and hosted automatic assignment is disabled.

On resume, 73 backend tests, 11 rollback-only SQL suites and the linked anonymous API suite passed again. The read-only adapter probe passed for both approved evidence buckets. Linked checks confirmed 14 migrations, four private Storage buckets, zero AI receipts, zero Storage objects and disabled automatic routing. The local backend readiness endpoint returned success. Live-test and privacy approval flags were scoped to the CLI process. Persistent live testing and Citizen-facing AI remain off.

The 14 migration hashes matched before and after execution, all linked versions matched, and no new migration or dependency change was needed. The frontend bundle contained no configured server credential. The frontend and backend remain running locally, with both AI activation flags disabled. Remaining backend, authentication, privacy, data and frontend obligations are tracked in the [final integration checklist](../supabase/FINAL_INTEGRATION_CHECKLIST.md).

Changes for this step are limited to server environment preparation, the provider verification mode, the probe and package script, and the linked configuration, README and checklist documentation.

Before final integration, authorize verified Citizen test accounts and complaint fixtures, approve real category and jurisdiction data and department mappings, and review the trusted routing and lifecycle identities. Custom SMTP, end-to-end email confirmation and password recovery, Google OAuth, independent concurrency, representative performance, physical camera testing, the frontend processing disclosure and final reporting orchestration remain open.
