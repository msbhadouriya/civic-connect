# Civic Connect Auth | Phase 1, Step 02.3

## Hosted configuration

MINOR PROJECT (`kvkucyelmhucimsklnrl`) has email sign-up and mandatory email confirmation enabled. The password policy requires at least 10 characters, uppercase and lowercase letters, and a digit. The SDK uses PKCE, token refresh and persistent session storage managed by Supabase. The app exchanges auth codes before changing hash routes and removes callback credentials from the address bar.

Development Site URL is `http://127.0.0.1:5173`. The remote allowlist contains just the three URLs below. Add exact URLs for an approved production origin at deployment.

- `http://127.0.0.1:5173/?auth_callback=email`
- `http://127.0.0.1:5173/?auth_callback=recovery`
- `http://127.0.0.1:5173/?auth_callback=google`

Custom SMTP is enabled. Password recovery uses an email code. Other PKCE email links should be opened in the browser that made the request. [Supabase SMTP guide](https://supabase.com/docs/guides/auth/auth-smtp) · [PKCE flow](https://supabase.com/docs/guides/auth/sessions/pkce-flow)

Google is disabled in the hosted project. In Google Cloud, create a Web application OAuth client, configure its consent screen and add the authorized redirect URI `https://kvkucyelmhucimsklnrl.supabase.co/auth/v1/callback`. Configure the Client ID and Client Secret under Supabase Authentication → Sign In / Providers → Google, then enable the provider. Keep the secret in Supabase and Google Cloud. The app's Google button checks provider availability before redirecting. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

## Profile security and mock isolation

Migration `20261206000200` reuses the existing Auth trigger, reads only permitted metadata and relies on database defaults for role and account status. It backfills missing profiles idempotently while preserving existing profiles. Authenticated users can select their own profile and can update only personal columns on active profiles. Email is displayed from Auth. Profiles remain protected from anonymous access, direct creation, ownership reassignment and role or status modification. Complaint-related RLS stays deny-by-default.

The citizen demo still stores complaints, notifications and feedback in the browser. Newly generated records are associated with the authenticated Supabase user UUID. The app filters private demo records by that ID, keeps drafts in the mounted wizard and drops the wizard at logout. Legacy email-keyed demo records are outside the new account scopes. Browser storage is suitable for sample data and does not provide server-side confidentiality.

## Verification

- **Live:** Auth config diff showed zero remaining declared changes. The remote migration is recorded and the rollback-only profile smoke test passed. It covered profile bootstrap, default citizen role, own read/edit, rejection of cross-user access, protected-column changes and anonymous reads, and existing complaint restrictions.
- **Live browser:** Invalid credentials, protected route redirect, error/expired-callback UI, Google availability and desktop/tablet/mobile Auth layout.
- **Simulated browser:** Form validation, confirmation-required state, PKCE exchange, session refresh persistence, profile edits, reset and password update, logout and camera-to-local-complaint submission.
- **Pending:** Actual inbox delivery, using emailed verification/resend and reset links, successful live account sign-in and Google consent callback. No hosted accounts or emails were created for browser tests. The database fixtures were rolled back.

## Password recovery by email code

The linked project uses custom SMTP and the recovery template in supabase/templates/recovery.html. The hosted OTP length is eight digits. Set VITE_PASSWORD_RESET_OTP=true when building against this project. Inbox delivery and live password changes require an account-owner test.

1. Configure a custom SMTP provider in Authentication > SMTP using a verified sender. Keep SMTP credentials in Supabase only.
2. In Authentication > Email Templates > Reset Password, use the contents of supabase/templates/recovery.html. Confirm the hosted email code length is eight digits.
3. Confirm delivery to an authorized test inbox. Set VITE_PASSWORD_RESET_OTP=true in .env.local and restart Vite. Test a fresh code, an invalid code, password update and subsequent login. Rebuild deployed clients when changing this flag.
4. To roll back, restore the default link template and disable the flag together.

The code form uses verifyOtp with type recovery and relies on the PASSWORD_RECOVERY event. It does not require a privileged key.
