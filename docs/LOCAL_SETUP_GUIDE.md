# Local setup

Use the existing Windows workspace and Node.js 24. Install root and server dependencies using their package locks when needed. Configure `.env.local` from the frontend example with the Supabase URL, publishable key and `VITE_API_BASE_URL=http://127.0.0.1:5000/api/v1`. Configure server values in `server/.env` using the server example. Keep the evidence and Gemini credentials server-side. Leave `AI_ENABLED=false` and `AI_LIVE_TEST_ENABLED=false` for normal operation.

```powershell
npm.cmd run dev -- --host 127.0.0.1
npm.cmd run dev:server
```

Open [Civic Connect](http://127.0.0.1:5173/) and check [backend readiness](http://127.0.0.1:5000/api/v1/ready). For hosted testing use an authorized Citizen who completed normal email verification. Complaint submission requires at least one approved active category. Use a private, authorized fixture photo. Evidence upload can be retried from the saved complaint.

For authorized custom SMTP, use a dedicated sender in the Supabase dashboard and enter its app password directly there. Google account configuration and sender authorization are separate. Email verification remains enforced. [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp) · [Google app passwords](https://support.google.com/accounts/answer/185833)
