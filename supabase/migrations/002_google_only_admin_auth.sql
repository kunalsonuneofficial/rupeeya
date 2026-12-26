-- ============================================================================
-- RUPEEYA — Migration 002: Google-Only Authentication & Single-Admin Hardening
-- ============================================================================
-- Preserves ALL existing tables, user profiles, transactions, print records,
-- payments, budgets, categories, settings, and audit logs.
--
-- IMPORTANT:
--   - Before running this migration on an existing database, inspect any
--     current admin row with:
--       SELECT id, email, display_name, role, created_at
--       FROM public.profiles
--       WHERE role = 'admin';
--   - If a different admin account exists, review it carefully before
--     re-assigning roles (this script will NOT silently overwrite or delete it).
-- ============================================================================

-- 1. Safely check existing admin state (non-destructive NOTICE only)
DO $$
DECLARE
  v_admin_count INT;
  v_admin_email TEXT;
BEGIN
  SELECT COUNT(*), MAX(email)
  INTO v_admin_count, v_admin_email
  FROM public.profiles
  WHERE role = 'admin';

  IF v_admin_count > 1 THEN
    RAISE EXCEPTION 'SAFETY HALT: Found % admin accounts in public.profiles. Resolve duplicates manually before migrating.', v_admin_count;
  ELSIF v_admin_count = 1 THEN
    RAISE NOTICE 'Existing admin account preserved: %. Verify it matches your ADMIN_EMAIL Edge Function secret.', COALESCE(v_admin_email, '(null email)');
  ELSE
    RAISE NOTICE 'No existing admin account found. The verified Google ADMIN_EMAIL will be assigned admin automatically on first sign-in.';
  END IF;
END $$;

-- 2. Add optional Google avatar_url column (preserves existing mascot avatars)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- 3. Remove public admin_exists() RPC (no longer needed without admin registration flow)
REVOKE ALL ON FUNCTION public.admin_exists() FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.admin_exists();

-- 4. Keep strictly ONE admin account guaranteed at the database level
CREATE UNIQUE INDEX IF NOT EXISTS one_admin_only
  ON public.profiles (role)
  WHERE role = 'admin';

-- 5. Harden role-protection trigger (SECURITY INVOKER so current_user reflects caller!)
--    Blocks ALL direct client inserts/updates that attempt to assign or modify `role`.
--    Only `service_role` (Edge Function `sync-user-role`) or direct DB owner can change roles.
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_jwt_role TEXT := COALESCE(auth.jwt()->>'role', auth.role(), '');
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'admin'
       AND v_jwt_role <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role can only be assigned by the server.';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       AND v_jwt_role <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Unauthorized: user roles cannot be modified directly.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

-- 6. Update handle_new_user() for Google OAuth metadata
--    ALWAYS defaults new accounts to 'friend'.
--    Admin promotion happens strictly inside server-side `sync-user-role`
--    using the protected `ADMIN_EMAIL` Edge Function secret.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_avatar_url TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'name'), ''),
    NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Rupeeya User'
  );
  v_avatar_url := NULLIF(trim(COALESCE(NEW.raw_user_meta_data->>'avatar_url', NEW.raw_user_meta_data->>'picture', '')), '');

  INSERT INTO public.profiles (id, role, display_name, email, avatar_key, avatar_color, avatar_url)
  VALUES (
    NEW.id,
    'friend', -- ALWAYS default to friend on signup; never trust client metadata
    left(v_name, 80),
    lower(NEW.email),
    'chaap',
    'sky',
    v_avatar_url
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 7. Ensure self-profile updates can never escalate role
DROP POLICY IF EXISTS "profiles_update_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (id = auth.uid() AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid()))
    OR public.is_admin()
  );

-- 8. Ensure deactivated friends cannot retain admin privileges via is_admin()
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
      AND is_active = TRUE
  );
$$;
