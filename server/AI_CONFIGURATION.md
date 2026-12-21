# AI configuration

The Step 04.11 model is `gemini-3.5-flash-lite`. The restricted CLI probe can run with `AI_ENABLED=false`, a configured server key and explicitly approved synthetic test settings. See [the verification runbook](AI_LIVE_VERIFICATION.md).

The backend reads `server/.env`. Keep `AI_ENABLED=false` during setup. The owner can create or select a key in [Google AI Studio](https://aistudio.google.com/api-keys) and enter it directly as `GEMINI_API_KEY` in that file. Choose a model supporting both inline WebP and structured JSON for the approved project tier and set `GEMINI_MODEL`. Frontend environment files must contain no Gemini credential.

Review the [provider data terms](AI_PRIVACY.md) before setting `AI_DATA_HANDLING_APPROVED=true` and enabling AI. For an authorized synthetic probe only, set `AI_LIVE_TEST_ENABLED=true`, run `npm.cmd --prefix server run ai:probe`, and restore the live-test flag afterward. The app status does not consume provider quota and general readiness depends on Supabase only.
