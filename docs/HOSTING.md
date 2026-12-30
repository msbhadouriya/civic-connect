# Civic Connect hosting

The local workflow remains `npm install` and `npm run dev` with Node 24.11+ in the 24.x line. Hosting uses two services and the existing Supabase project. No migration or data reset is required.

## Render API

Use the root `render.yaml` Blueprint on main. It builds from `server`, binds to the platform port and keeps automatic redeploys off. For manual setup, use the same commands and environment settings as the Blueprint. Provide the requested values in Render.

- `FRONTEND_ORIGINS` accepts exact HTTPS origins separated by commas. Use the planned Vercel production origin, then update it if the final domain differs. Omit paths and trailing slashes. Avoid wildcard preview domains.
- Use the existing project's `SUPABASE_PUBLISHABLE_KEY` and dedicated `SUPABASE_EVIDENCE_SECRET_KEY`. The backend verifies both private evidence buckets at startup when storage is enabled.
- Set `GEMINI_MODEL` and `GEMINI_API_KEY` from the working backend configuration. Set `AI_DATA_HANDLING_APPROVED` and `AI_PRODUCTION_AUTOMATIC_ANALYSIS` to `true` only when external processing of hosted photos is approved. Otherwise set both to `false`. Automatic reporting depends on these settings. The local AI flag cannot enable hosted analysis.
- Check `/api/v1/health` and `/api/v1/ready` on the resulting Render URL. Keep live probe mode off.

## Vercel frontend

Import the repository root as Vite on Node 24.x. Set these public build variables before deploying.

- `VITE_API_BASE_URL=https://YOUR-SERVICE.onrender.com/api/v1`
- `VITE_SUPABASE_URL=https://kvkucyelmhucimsklnrl.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY` from the same project
- `VITE_PASSWORD_RESET_OTP` matching the configured Supabase recovery template

Never copy server secrets into Vercel or a VITE variable. Redeploy the frontend after changing build variables. Add the actual frontend URL to Supabase Auth redirect URLs and retain the local development URLs.

## Acceptance

Check the production origin against Render CORS and test sign-in, recovery, image analysis, private evidence, tracking, admin verification, QA and logout with authorized accounts. Test an unauthorized origin separately. The health endpoint alone does not verify these flows.
