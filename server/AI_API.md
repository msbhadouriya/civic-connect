# AI API reference

All three routes are under `/api/v1`. They require a Bearer session, verified email and Citizen role and return the standard request ID envelope with `Cache-Control: no-store`.

| Route | Contract |
| --- | --- |
| `GET /ai/status` | Allows restricted verified reads. Returns safe availability state and `manualFallbackAvailable`. No provider call. |
| `POST /ai/analyze-image` | Active Citizen. Multipart with one `file`, `consent=true`, optional `description` up to 1,000 characters. Description is accepted solely for API compatibility and is excluded from analysis. Returns observations, issue detection, category, title, description, severity, quality, authenticity clues, review flag and schema version. Category catalogue lookup and one provider request are typical. There are no writes. |
| `GET /complaints/:id/ai-duplicate-assessment` | Active owner. No query fields. Up to three reviewed public IDs, an assessment status, confirmation flag and coarse proximity. No provider or Storage call. Limit 10 per minute per Citizen. |

Image analysis uses [the image and cost limits](AI_IMAGE_ANALYSIS.md). Simultaneous requests for the same sanitized image and Citizen can receive 409. Completed results are transient and a later retry may run again. Common error outcomes include 400 for invalid fields or consent, 401/403 for authentication or authorization, 404 for withheld complaint, 413 for size, 415 for media type, 422 for undecodable images, 429 for budget, and 503 for unavailable dependencies or provider. Live Gemini and authorized Citizen verification are deferred.
