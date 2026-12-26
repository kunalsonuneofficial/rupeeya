# Rupeeya — Google-Only Auth Setup, Migration & Deployment Guide

> **Tagline:** Your Money. Your Progress.  
> **Auth Mode:** Google-only OAuth (single **"Continue with Google"** button — no email/password, no role selector, no separate admin registration)  
> **Authorized Admin Email:** Configured strictly server-side via Supabase Edge Function secret `ADMIN_EMAIL` (`kunalsonune4532@gmail.com`).

---

## Step 1: Inspect Existing Database Admin Identity (Safe Check First!)

Before running any migration on an existing database, open **Supabase SQL Editor** → **New query** and run this **read-only** query:

```sql
SELECT id, email, display_name, role, is_active, created_at
FROM public.profiles
WHERE role = 'admin';
```

- **0 rows returned:** Fresh or no admin yet — proceed straight to Step 2.
- **1 row with `kunalsonune4532@gmail.com`:** Perfect! Proceed straight to Step 2.
- **1 row with a DIFFERENT email:** **Do NOT delete data.** Before switching, decide how you want to migrate existing admin-owned records (`personal_transactions`, `print_records`, `print_payments` have foreign keys to `profiles.id` with `ON DELETE RESTRICT`), OR inspect what belongs to that row:
  ```sql
  SELECT
    (SELECT COUNT(*) FROM public.personal_transactions) AS personal_tx,
    (SELECT COUNT(*) FROM public.print_records) AS print_records,
    (SELECT COUNT(*) FROM public.print_payments) AS print_payments;
  ```
  If you want to demote that old profile to `friend` (preserving all financial records and audit logs intact), run this **only after reviewing**:
  ```sql
  UPDATE public.profiles
  SET role = 'friend'
  WHERE role = 'admin' AND lower(email) <> lower('kunalsonune4532@gmail.com');
  ```
  After that, signing in with `kunalsonune4532@gmail.com` via Google will automatically promote your verified Google profile to `admin` via `sync-user-role`. (Because `personal_transactions`, `monthly_budgets`, `print_records`, etc. are admin-scoped via `is_admin()`, all existing financial records remain 100% intact and immediately accessible to the new admin account!)

---

## Step 2: Run Database Migrations

In **Supabase SQL Editor**:
1. If setting up a fresh database, run [001_initial_schema.sql](file:///c:/Users/Kunal/OneDrive/Desktop/Rupeeya/rupeeya/supabase/migrations/001_initial_schema.sql).
2. Run [002_google_only_admin_auth.sql](file:///c:/Users/Kunal/OneDrive/Desktop/Rupeeya/rupeeya/supabase/migrations/002_google_only_admin_auth.sql).
   - Preserves all existing tables and user data.
   - Adds optional `avatar_url` column.
   - Removes the legacy `admin_exists()` RPC.
   - Ensures `handle_new_user()` always defaults new users to `friend`.
   - Keeps `one_admin_only` partial unique index and hardened `protect_profile_role()` trigger.

### Optional: Verify RLS & Financial Math
Run [rls_and_integrity_test.sql](file:///c:/Users/Kunal/OneDrive/Desktop/Rupeeya/rupeeya/supabase/tests/rls_and_integrity_test.sql) inside SQL Editor (it rolls back automatically so zero test rows persist).

---

## Step 3: Set Server Secret `ADMIN_EMAIL` & Deploy `sync-user-role`

> If you previously deployed the old `register-admin` Edge Function, delete it in Supabase Dashboard → **Edge Functions** → `register-admin` → **Delete** (or `npx supabase functions delete register-admin`).

### Option A — Supabase CLI
From `c:\Users\Kunal\OneDrive\Desktop\Rupeeya\rupeeya`:

```powershell
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set ADMIN_EMAIL="kunalsonune4532@gmail.com"
npx supabase functions deploy sync-user-role
npx supabase functions delete register-admin
```

### Option B — Supabase Dashboard UI
1. Go to **Project Settings** → **Edge Functions** → **Secrets**.
2. Add a secret:
   - **Name:** `ADMIN_EMAIL`
   - **Value:** `kunalsonune4532@gmail.com`
3. Go to **Edge Functions** → **Deploy a new function** → **Via Editor**.
4. Name it **`sync-user-role`**.
5. Paste the full contents of [index.ts](file:///c:/Users/Kunal/OneDrive/Desktop/Rupeeya/rupeeya/supabase/functions/sync-user-role/index.ts).
6. Keep **Verify JWT** enabled (`true`).
7. Click **Deploy**.

---

## Step 4: Configure Google Cloud Console (OAuth 2.0)

1. Open https://console.cloud.google.com/ → select or create a project (e.g., `Rupeeya`).
2. Go to **APIs & Services** → **OAuth consent screen**:
   - Choose **External**.
   - App name: `Rupeeya`
   - Support email & Developer contact: `kunalsonune4532@gmail.com`
   - Scopes: `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile`
   - Add test users (while in Testing mode) or click **Publish App** so friends can sign in with any Google account.
3. Go to **APIs & Services** → **Credentials** → **Create Credentials** → **OAuth client ID**:
   - Application type: **Web application**
   - Name: `Rupeeya Web`
   - **Authorized JavaScript origins:**
     - `http://localhost:5173`
     - `https://YOUR_VERCEL_DOMAIN.vercel.app`
   - **Authorized redirect URIs:**
     - Copy the exact **Callback URL** shown in Supabase → **Authentication** → **Providers** → **Google** (format: `https://YOUR_PROJECT_REF.supabase.co/auth/v1/callback`).
4. Copy the generated **Client ID** and **Client Secret**.

---

## Step 5: Configure Supabase Authentication (Google-Only)

1. In Supabase Dashboard → **Authentication** → **Providers**:
   - **Google:** Toggle **Enable**, paste your Google **Client ID** and **Client Secret**, and click **Save**.
   - **Email:** Toggle **Disable Email provider** so email/password sign-in cannot bypass Google-only auth (or ensure no password signups are allowed).
2. In **Authentication** → **URL Configuration**:
   - **Site URL:** `http://localhost:5173` (update to `https://YOUR_VERCEL_DOMAIN.vercel.app` when live).
   - **Redirect URLs:** Add both:
     - `http://localhost:5173/**`
     - `https://YOUR_VERCEL_DOMAIN.vercel.app/**`

---

## Step 6: Frontend Environment Variables & Deployment

Your `rupeeya/.env` already uses:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=YOUR_SUPABASE_PUBLISHABLE_KEY
```

*(Never put `SUPABASE_SERVICE_ROLE_KEY` or `ADMIN_EMAIL` in `.env` or Vercel frontend env vars!)*

Add those same two variables in **Vercel → Project Settings → Environment Variables**, then deploy.

---

## Security Verification Checklist

- [ ] Unauthenticated users see **only** the **"Continue with Google"** button (no email/password, no role selector, no admin/user login split)
- [ ] Signing in with `kunalsonune4532@gmail.com` automatically verifies via `sync-user-role`, assigns `role = 'admin'`, and opens the **Admin Dashboard**
- [ ] Signing in with any other Google account automatically assigns `role = 'friend'` and opens the **User/Friend Dashboard**
- [ ] Friends cannot read admin finance tables or other friends' print/payment records (enforced by PostgreSQL RLS)
- [ ] Friends cannot change their own `role` via browser console or API calls (enforced by `protect_profile_role()` trigger + RLS `WITH CHECK`)
- [ ] Only one `admin` row can exist in `public.profiles` (enforced by `one_admin_only` partial unique index)
- [ ] Legacy `register-admin` Edge Function and admin registration UI are completely removed
