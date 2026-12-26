-- ============================================================================
-- RUPEEYA — Complete PostgreSQL Schema, RLS Policies, Triggers & Atomic RPCs
-- ============================================================================
-- Monetary Storage: ALL amounts are stored as integer paise (BIGINT).
--   ₹1.00 = 100 paise.  This eliminates floating-point rounding bugs.
-- Security Model:
--   - Exactly TWO roles: 'admin' and 'friend'.
--   - At most ONE 'admin' profile allowed (enforced by partial unique index).
--   - RLS enabled on EVERY table with deny-by-default semantics.
--   - Users can NEVER promote themselves to 'admin'.
--   - Friends can ONLY read their own profile, print records, and payments.
--   - Admin registration happens ONLY via the protected Edge Function
--     `supabase/functions/register-admin` using server-side secrets.
-- ============================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. TABLES
-- ----------------------------------------------------------------------------

-- Profiles (1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'friend' CHECK (role IN ('admin', 'friend')),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 80),
  email TEXT,
  avatar_key TEXT NOT NULL DEFAULT 'sikka',
  avatar_color TEXT NOT NULL DEFAULT 'emerald',
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce strictly ONE admin account in the entire database
CREATE UNIQUE INDEX IF NOT EXISTS one_admin_only
  ON public.profiles (role)
  WHERE role = 'admin';

CREATE INDEX IF NOT EXISTS idx_profiles_role ON public.profiles (role);
CREATE INDEX IF NOT EXISTS idx_profiles_active ON public.profiles (is_active);

-- Admin Settings (singleton row: id = 1)
CREATE TABLE IF NOT EXISTS public.admin_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  app_name TEXT NOT NULL DEFAULT 'Rupeeya',
  currency_code TEXT NOT NULL DEFAULT 'INR' CHECK (currency_code = 'INR'),
  opening_balance_paise BIGINT NOT NULL DEFAULT 0 CHECK (opening_balance_paise >= 0),
  default_price_per_page_paise INTEGER NOT NULL DEFAULT 200 CHECK (default_price_per_page_paise >= 0),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.admin_settings (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- Expense Categories (default + custom)
CREATE TABLE IF NOT EXISTS public.expense_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 40),
  icon_key TEXT NOT NULL DEFAULT 'tag',
  color_key TEXT NOT NULL DEFAULT 'slate',
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_name_unique
  ON public.expense_categories (LOWER(trim(name)));

-- Personal Finance Transactions (income, budget_addition, expense)
CREATE TABLE IF NOT EXISTS public.personal_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type TEXT NOT NULL CHECK (type IN ('income', 'budget_addition', 'expense')),
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0 AND amount_paise <= 99999999999),
  category_id UUID REFERENCES public.expense_categories(id) ON DELETE SET NULL,
  description TEXT NOT NULL CHECK (char_length(trim(description)) BETWEEN 1 AND 200),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 1000),
  transaction_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_personal_tx_date ON public.personal_transactions (transaction_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_personal_tx_type ON public.personal_transactions (type) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_personal_tx_category ON public.personal_transactions (category_id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_personal_tx_created_at ON public.personal_transactions (created_at DESC) WHERE deleted_at IS NULL;

-- Monthly Budgets (independent per YYYY-MM, never auto-carried forward)
CREATE TABLE IF NOT EXISTS public.monthly_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_month TEXT NOT NULL UNIQUE CHECK (year_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  budget_paise BIGINT NOT NULL CHECK (budget_paise >= 0 AND budget_paise <= 99999999999),
  notes TEXT CHECK (notes IS NULL OR char_length(notes) <= 500),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Category-wise Monthly Budgets
CREATE TABLE IF NOT EXISTS public.category_budgets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  year_month TEXT NOT NULL CHECK (year_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  category_id UUID NOT NULL REFERENCES public.expense_categories(id) ON DELETE CASCADE,
  budget_paise BIGINT NOT NULL CHECK (budget_paise >= 0 AND budget_paise <= 99999999999),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (year_month, category_id)
);

CREATE INDEX IF NOT EXISTS idx_category_budgets_month ON public.category_budgets (year_month);

-- Printing Records (charges added by admin for friends; NEVER erased by payments)
CREATE TABLE IF NOT EXISTS public.print_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  friend_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  pages INTEGER NOT NULL CHECK (pages > 0 AND pages <= 100000),
  price_per_page_paise INTEGER CHECK (price_per_page_paise IS NULL OR price_per_page_paise >= 0),
  total_paise BIGINT NOT NULL CHECK (total_paise > 0 AND total_paise <= 99999999999),
  description TEXT NOT NULL DEFAULT 'Print job' CHECK (char_length(trim(description)) BETWEEN 1 AND 200),
  print_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_print_records_friend ON public.print_records (friend_id, print_date DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_print_records_date ON public.print_records (print_date DESC) WHERE deleted_at IS NULL;

-- Printing Payments (manual cash payments recorded by admin; supports partial payments)
CREATE TABLE IF NOT EXISTS public.print_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  friend_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  amount_paise BIGINT NOT NULL CHECK (amount_paise > 0 AND amount_paise <= 99999999999),
  payment_date DATE NOT NULL DEFAULT CURRENT_DATE,
  note TEXT CHECK (note IS NULL OR char_length(note) <= 500),
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'voided')),
  idempotency_key TEXT UNIQUE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_print_payments_friend ON public.print_payments (friend_id, payment_date DESC);
CREATE INDEX IF NOT EXISTS idx_print_payments_date ON public.print_payments (payment_date DESC);

-- Audit Logs (immutable record of important financial & account actions)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE', 'SOFT_DELETE', 'PAYMENT', 'ROLE_CHANGE')),
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

-- Achievements (server-tracked badges unlocked from real activity)
CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_key TEXT NOT NULL CHECK (char_length(badge_key) BETWEEN 1 AND 60),
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, badge_key)
);

-- ----------------------------------------------------------------------------
-- 2. SEED DEFAULT EXPENSE CATEGORIES
-- ----------------------------------------------------------------------------
INSERT INTO public.expense_categories (name, icon_key, color_key, is_default)
VALUES
  ('Food', 'utensils', 'amber', TRUE),
  ('Travel', 'bus', 'sky', TRUE),
  ('Shopping', 'bag', 'purple', TRUE),
  ('Education', 'book', 'emerald', TRUE),
  ('Entertainment', 'gamepad', 'rose', TRUE),
  ('Personal', 'heart', 'pink', TRUE),
  ('Other', 'tag', 'slate', TRUE)
ON CONFLICT (LOWER(trim(name))) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 3. SECURITY HELPER FUNCTIONS
-- ----------------------------------------------------------------------------

-- Check whether current authenticated user is the Admin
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

-- Public-safe check whether an admin account already exists (returns boolean ONLY)
CREATE OR REPLACE FUNCTION public.admin_exists()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.admin_exists() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_exists() TO anon, authenticated;

-- Maintain updated_at timestamp automatically
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$;

-- Prevent clients from escalating or altering their own role
-- (SECURITY INVOKER so current_user accurately reflects the caller!)
CREATE OR REPLACE FUNCTION public.protect_profile_role()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.role = 'admin'
       AND COALESCE(auth.role(), '') <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Unauthorized: admin role can only be assigned by the server.';
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       AND COALESCE(auth.role(), '') <> 'service_role'
       AND current_user NOT IN ('postgres', 'supabase_admin') THEN
      RAISE EXCEPTION 'Unauthorized: user roles cannot be modified directly.';
    END IF;
    RETURN NEW;
  END IF;

  RETURN NEW;
END;
$$;

-- Automatically create a 'friend' profile on auth.users signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name TEXT;
  v_avatar TEXT;
  v_color TEXT;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(NEW.raw_user_meta_data->>'display_name'), ''),
    NULLIF(split_part(COALESCE(NEW.email, ''), '@', 1), ''),
    'Friend'
  );
  v_avatar := COALESCE(NULLIF(NEW.raw_user_meta_data->>'avatar_key', ''), 'sikka');
  v_color := COALESCE(NULLIF(NEW.raw_user_meta_data->>'avatar_color', ''), 'emerald');

  INSERT INTO public.profiles (id, role, display_name, email, avatar_key, avatar_color)
  VALUES (
    NEW.id,
    'friend', -- ALWAYS default to friend. Admin is promoted strictly server-side.
    left(v_name, 80),
    NEW.email,
    v_avatar,
    v_color
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

-- Generic audit log trigger
CREATE OR REPLACE FUNCTION public.log_audit_event()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_action TEXT;
  v_entity_id UUID;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'INSERT';
    v_entity_id := NEW.id;
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, new_data)
    VALUES (auth.uid(), v_action, TG_TABLE_NAME, v_entity_id, to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF TG_TABLE_NAME IN ('personal_transactions', 'print_records')
       AND (OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL) THEN
      v_action := 'SOFT_DELETE';
    ELSIF TG_TABLE_NAME = 'profiles' AND (OLD.role IS DISTINCT FROM NEW.role) THEN
      v_action := 'ROLE_CHANGE';
    ELSE
      v_action := 'UPDATE';
    END IF;
    v_entity_id := NEW.id;
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (auth.uid(), v_action, TG_TABLE_NAME, v_entity_id, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'DELETE';
    v_entity_id := OLD.id;
    INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, old_data)
    VALUES (auth.uid(), v_action, TG_TABLE_NAME, v_entity_id, to_jsonb(OLD));
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. TRIGGERS
-- ----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

DROP TRIGGER IF EXISTS trg_protect_profile_role ON public.profiles;
CREATE TRIGGER trg_protect_profile_role
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.protect_profile_role();

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_admin_settings_updated_at ON public.admin_settings;
CREATE TRIGGER trg_admin_settings_updated_at
  BEFORE UPDATE ON public.admin_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_expense_categories_updated_at ON public.expense_categories;
CREATE TRIGGER trg_expense_categories_updated_at
  BEFORE UPDATE ON public.expense_categories
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_personal_tx_updated_at ON public.personal_transactions;
CREATE TRIGGER trg_personal_tx_updated_at
  BEFORE UPDATE ON public.personal_transactions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_monthly_budgets_updated_at ON public.monthly_budgets;
CREATE TRIGGER trg_monthly_budgets_updated_at
  BEFORE UPDATE ON public.monthly_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_category_budgets_updated_at ON public.category_budgets;
CREATE TRIGGER trg_category_budgets_updated_at
  BEFORE UPDATE ON public.category_budgets
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_print_records_updated_at ON public.print_records;
CREATE TRIGGER trg_print_records_updated_at
  BEFORE UPDATE ON public.print_records
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

DROP TRIGGER IF EXISTS trg_print_payments_updated_at ON public.print_payments;
CREATE TRIGGER trg_print_payments_updated_at
  BEFORE UPDATE ON public.print_payments
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Audit triggers on sensitive tables
DROP TRIGGER IF EXISTS trg_audit_personal_tx ON public.personal_transactions;
CREATE TRIGGER trg_audit_personal_tx
  AFTER INSERT OR UPDATE OR DELETE ON public.personal_transactions
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_print_records ON public.print_records;
CREATE TRIGGER trg_audit_print_records
  AFTER INSERT OR UPDATE OR DELETE ON public.print_records
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_print_payments ON public.print_payments;
CREATE TRIGGER trg_audit_print_payments
  AFTER INSERT OR UPDATE OR DELETE ON public.print_payments
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_monthly_budgets ON public.monthly_budgets;
CREATE TRIGGER trg_audit_monthly_budgets
  AFTER INSERT OR UPDATE OR DELETE ON public.monthly_budgets
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

DROP TRIGGER IF EXISTS trg_audit_profiles ON public.profiles;
CREATE TRIGGER trg_audit_profiles
  AFTER UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.log_audit_event();

-- ----------------------------------------------------------------------------
-- 5. ATOMIC FINANCIAL RPC FUNCTIONS (Transactions & Accurate Summaries)
-- ----------------------------------------------------------------------------

-- Atomic Print Record creation (admin-only)
CREATE OR REPLACE FUNCTION public.add_print_record(
  p_friend_id UUID,
  p_pages INTEGER,
  p_price_per_page_paise INTEGER DEFAULT NULL,
  p_total_paise BIGINT DEFAULT NULL,
  p_description TEXT DEFAULT 'Print job',
  p_print_date DATE DEFAULT CURRENT_DATE
)
RETURNS public.print_records
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_friend_exists BOOLEAN;
  v_computed_total BIGINT;
  v_record public.print_records;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: only the admin can add print records.';
  END IF;

  IF p_pages IS NULL OR p_pages <= 0 OR p_pages > 100000 THEN
    RAISE EXCEPTION 'Invalid page count: must be between 1 and 100,000.';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.profiles WHERE id = p_friend_id AND role = 'friend'
  ) INTO v_friend_exists;

  IF NOT v_friend_exists THEN
    RAISE EXCEPTION 'Invalid friend account selected.';
  END IF;

  IF p_price_per_page_paise IS NOT NULL THEN
    IF p_price_per_page_paise < 0 THEN
      RAISE EXCEPTION 'Price per page cannot be negative.';
    END IF;
    v_computed_total := (p_pages::BIGINT) * (p_price_per_page_paise::BIGINT);
  ELSE
    v_computed_total := p_total_paise;
  END IF;

  IF v_computed_total IS NULL OR v_computed_total <= 0 THEN
    RAISE EXCEPTION 'Total print amount must be greater than zero.';
  END IF;

  INSERT INTO public.print_records (
    friend_id, pages, price_per_page_paise, total_paise, description, print_date, created_by
  )
  VALUES (
    p_friend_id,
    p_pages,
    p_price_per_page_paise,
    v_computed_total,
    COALESCE(NULLIF(trim(p_description), ''), 'Print job'),
    COALESCE(p_print_date, CURRENT_DATE),
    auth.uid()
  )
  RETURNING * INTO v_record;

  RETURN v_record;
END;
$$;

-- Atomic Payment Recording with Row Locking, Idempotency & Overpayment Guard
CREATE OR REPLACE FUNCTION public.record_print_payment(
  p_friend_id UUID,
  p_amount_paise BIGINT,
  p_payment_date DATE DEFAULT CURRENT_DATE,
  p_note TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.print_payments;
  v_total_charges BIGINT;
  v_total_paid BIGINT;
  v_pending BIGINT;
  v_payment public.print_payments;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: only the admin can record payments.';
  END IF;

  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;

  -- Idempotency check: safely return existing record on duplicate submission
  IF p_idempotency_key IS NOT NULL AND trim(p_idempotency_key) <> '' THEN
    SELECT * INTO v_existing
    FROM public.print_payments
    WHERE idempotency_key = trim(p_idempotency_key);

    IF FOUND THEN
      RETURN jsonb_build_object(
        'duplicate', TRUE,
        'payment', to_jsonb(v_existing)
      );
    END IF;
  END IF;

  -- Serialize concurrent payments for this friend
  PERFORM 1
  FROM public.profiles
  WHERE id = p_friend_id AND role = 'friend'
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid friend account selected.';
  END IF;

  SELECT COALESCE(SUM(total_paise), 0)
  INTO v_total_charges
  FROM public.print_records
  WHERE friend_id = p_friend_id AND deleted_at IS NULL;

  SELECT COALESCE(SUM(amount_paise), 0)
  INTO v_total_paid
  FROM public.print_payments
  WHERE friend_id = p_friend_id AND status = 'confirmed';

  v_pending := v_total_charges - v_total_paid;

  IF v_pending <= 0 THEN
    RAISE EXCEPTION 'This friend has no pending balance to pay.';
  END IF;

  IF p_amount_paise > v_pending THEN
    RAISE EXCEPTION 'Payment exceeds pending balance of ₹%.', to_char(v_pending / 100.0, 'FM999999990.00');
  END IF;

  INSERT INTO public.print_payments (
    friend_id, amount_paise, payment_date, note, status, idempotency_key, created_by
  )
  VALUES (
    p_friend_id,
    p_amount_paise,
    COALESCE(p_payment_date, CURRENT_DATE),
    NULLIF(trim(COALESCE(p_note, '')), ''),
    'confirmed',
    NULLIF(trim(COALESCE(p_idempotency_key, '')), ''),
    auth.uid()
  )
  RETURNING * INTO v_payment;

  RETURN jsonb_build_object(
    'duplicate', FALSE,
    'payment', to_jsonb(v_payment),
    'new_total_paid_paise', v_total_paid + p_amount_paise,
    'new_pending_paise', v_pending - p_amount_paise,
    'lifetime_charges_paise', v_total_charges
  );
END;
$$;

-- Print summaries RPC (admin sees all friends; friend sees ONLY themselves)
CREATE OR REPLACE FUNCTION public.get_print_summaries(p_friend_id UUID DEFAULT NULL)
RETURNS TABLE (
  friend_id UUID,
  display_name TEXT,
  email TEXT,
  avatar_key TEXT,
  avatar_color TEXT,
  is_active BOOLEAN,
  total_pages BIGINT,
  lifetime_charges_paise BIGINT,
  total_paid_paise BIGINT,
  pending_paise BIGINT,
  payment_status TEXT,
  last_print_date DATE,
  last_payment_date DATE,
  print_count BIGINT,
  payment_count BIGINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_admin BOOLEAN := public.is_admin();
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.';
  END IF;

  IF NOT v_is_admin AND p_friend_id IS NOT NULL AND p_friend_id <> v_uid THEN
    RAISE EXCEPTION 'Forbidden: you can only view your own printing summary.';
  END IF;

  RETURN QUERY
  WITH charges AS (
    SELECT
      pr.friend_id,
      COALESCE(SUM(pr.pages), 0)::BIGINT AS total_pages,
      COALESCE(SUM(pr.total_paise), 0)::BIGINT AS total_charges,
      MAX(pr.print_date) AS last_print_date,
      COUNT(*)::BIGINT AS print_count
    FROM public.print_records pr
    WHERE pr.deleted_at IS NULL
    GROUP BY pr.friend_id
  ),
  payments AS (
    SELECT
      pp.friend_id,
      COALESCE(SUM(pp.amount_paise), 0)::BIGINT AS total_paid,
      MAX(pp.payment_date) AS last_payment_date,
      COUNT(*)::BIGINT AS payment_count
    FROM public.print_payments pp
    WHERE pp.status = 'confirmed'
    GROUP BY pp.friend_id
  )
  SELECT
    p.id AS friend_id,
    p.display_name,
    p.email,
    p.avatar_key,
    p.avatar_color,
    p.is_active,
    COALESCE(c.total_pages, 0)::BIGINT AS total_pages,
    COALESCE(c.total_charges, 0)::BIGINT AS lifetime_charges_paise,
    COALESCE(pay.total_paid, 0)::BIGINT AS total_paid_paise,
    GREATEST(COALESCE(c.total_charges, 0) - COALESCE(pay.total_paid, 0), 0)::BIGINT AS pending_paise,
    CASE
      WHEN COALESCE(c.total_charges, 0) = 0 THEN 'paid'
      WHEN COALESCE(pay.total_paid, 0) >= COALESCE(c.total_charges, 0) THEN 'paid'
      WHEN COALESCE(pay.total_paid, 0) > 0 THEN 'partial'
      ELSE 'pending'
    END AS payment_status,
    c.last_print_date,
    pay.last_payment_date,
    COALESCE(c.print_count, 0)::BIGINT AS print_count,
    COALESCE(pay.payment_count, 0)::BIGINT AS payment_count
  FROM public.profiles p
  LEFT JOIN charges c ON c.friend_id = p.id
  LEFT JOIN payments pay ON pay.friend_id = p.id
  WHERE p.role = 'friend'
    AND (
      (v_is_admin AND (p_friend_id IS NULL OR p.id = p_friend_id))
      OR (NOT v_is_admin AND p.id = v_uid)
    )
  ORDER BY pending_paise DESC, p.display_name ASC;
END;
$$;

-- Admin Personal Finance Summary RPC (Admin-only, exact integer paise math)
-- Uses caller-provided local date/month so timezone displays match the user's device!
CREATE OR REPLACE FUNCTION public.admin_finance_summary(
  p_today DATE DEFAULT CURRENT_DATE,
  p_year_month TEXT DEFAULT to_char(CURRENT_DATE, 'YYYY-MM')
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_opening BIGINT;
  v_income BIGINT;
  v_budget_add BIGINT;
  v_expenses_life BIGINT;
  v_expenses_today BIGINT;
  v_expenses_week BIGINT;
  v_expenses_month BIGINT;
  v_expenses_year BIGINT;
  v_monthly_budget BIGINT;
  v_week_start DATE;
  v_month_start DATE;
  v_month_end DATE;
  v_year_start DATE;
  v_year_end DATE;
  v_available BIGINT;
  v_remaining_budget BIGINT;
  v_util_pct NUMERIC;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Forbidden: admin access required.';
  END IF;

  v_week_start := date_trunc('week', p_today::TIMESTAMPTZ)::DATE;
  v_month_start := to_date(p_year_month || '-01', 'YYYY-MM-DD');
  v_month_end := (v_month_start + INTERVAL '1 month' - INTERVAL '1 day')::DATE;
  v_year_start := make_date(EXTRACT(YEAR FROM p_today)::INT, 1, 1);
  v_year_end := make_date(EXTRACT(YEAR FROM p_today)::INT, 12, 31);

  SELECT COALESCE(opening_balance_paise, 0)
  INTO v_opening
  FROM public.admin_settings
  WHERE id = 1;

  SELECT
    COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'budget_addition' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'expense' AND transaction_date = p_today THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'expense' AND transaction_date >= v_week_start AND transaction_date <= p_today THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'expense' AND transaction_date >= v_month_start AND transaction_date <= v_month_end THEN amount_paise ELSE 0 END), 0),
    COALESCE(SUM(CASE WHEN type = 'expense' AND transaction_date >= v_year_start AND transaction_date <= v_year_end THEN amount_paise ELSE 0 END), 0)
  INTO
    v_income,
    v_budget_add,
    v_expenses_life,
    v_expenses_today,
    v_expenses_week,
    v_expenses_month,
    v_expenses_year
  FROM public.personal_transactions
  WHERE deleted_at IS NULL;

  SELECT COALESCE(budget_paise, 0)
  INTO v_monthly_budget
  FROM public.monthly_budgets
  WHERE year_month = p_year_month;

  v_monthly_budget := COALESCE(v_monthly_budget, 0);

  -- Formula: Available Balance = Opening Balance + Total Income + Total Budget Additions - Total Expenses
  -- Note: Monthly budget is strictly separate and NEVER added to available balance.
  v_available := COALESCE(v_opening, 0) + v_income + v_budget_add - v_expenses_life;
  v_remaining_budget := v_monthly_budget - v_expenses_month;
  v_util_pct := CASE
    WHEN v_monthly_budget > 0 THEN ROUND((v_expenses_month::NUMERIC / v_monthly_budget::NUMERIC) * 100, 1)
    ELSE 0
  END;

  RETURN jsonb_build_object(
    'opening_balance_paise', COALESCE(v_opening, 0),
    'total_income_paise', v_income,
    'total_budget_additions_paise', v_budget_add,
    'total_money_added_paise', v_income + v_budget_add,
    'lifetime_expenses_paise', v_expenses_life,
    'available_balance_paise', v_available,
    'today_expenses_paise', v_expenses_today,
    'week_expenses_paise', v_expenses_week,
    'month_expenses_paise', v_expenses_month,
    'year_expenses_paise', v_expenses_year,
    'year_month', p_year_month,
    'monthly_budget_paise', v_monthly_budget,
    'remaining_budget_paise', v_remaining_budget,
    'budget_utilization_pct', v_util_pct
  );
END;
$$;

-- Restrict RPC execute privileges explicitly
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

REVOKE ALL ON FUNCTION public.add_print_record(UUID, INTEGER, INTEGER, BIGINT, TEXT, DATE) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.add_print_record(UUID, INTEGER, INTEGER, BIGINT, TEXT, DATE) TO authenticated;

REVOKE ALL ON FUNCTION public.record_print_payment(UUID, BIGINT, DATE, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_print_payment(UUID, BIGINT, DATE, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_print_summaries(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_print_summaries(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_finance_summary(DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_finance_summary(DATE, TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.category_budgets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;

-- PROFILES
DROP POLICY IF EXISTS "profiles_select_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_self_or_admin"
  ON public.profiles FOR SELECT
  USING (id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "profiles_update_self_or_admin" ON public.profiles;
CREATE POLICY "profiles_update_self_or_admin"
  ON public.profiles FOR UPDATE
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    (id = auth.uid() AND role = (SELECT role FROM public.profiles WHERE id = auth.uid()))
    OR public.is_admin()
  );

-- ADMIN SETTINGS (admin-only read/write)
DROP POLICY IF EXISTS "admin_settings_admin_all" ON public.admin_settings;
CREATE POLICY "admin_settings_admin_all"
  ON public.admin_settings FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- EXPENSE CATEGORIES (admin-only — part of personal finances)
DROP POLICY IF EXISTS "expense_categories_admin_all" ON public.expense_categories;
CREATE POLICY "expense_categories_admin_all"
  ON public.expense_categories FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- PERSONAL TRANSACTIONS (admin-only)
DROP POLICY IF EXISTS "personal_transactions_admin_all" ON public.personal_transactions;
CREATE POLICY "personal_transactions_admin_all"
  ON public.personal_transactions FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- MONTHLY BUDGETS (admin-only)
DROP POLICY IF EXISTS "monthly_budgets_admin_all" ON public.monthly_budgets;
CREATE POLICY "monthly_budgets_admin_all"
  ON public.monthly_budgets FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- CATEGORY BUDGETS (admin-only)
DROP POLICY IF EXISTS "category_budgets_admin_all" ON public.category_budgets;
CREATE POLICY "category_budgets_admin_all"
  ON public.category_budgets FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- PRINT RECORDS (admin full control; friend reads ONLY own non-deleted records)
DROP POLICY IF EXISTS "print_records_select_own_or_admin" ON public.print_records;
CREATE POLICY "print_records_select_own_or_admin"
  ON public.print_records FOR SELECT
  USING (
    public.is_admin()
    OR (friend_id = auth.uid() AND deleted_at IS NULL)
  );

DROP POLICY IF EXISTS "print_records_admin_insert" ON public.print_records;
CREATE POLICY "print_records_admin_insert"
  ON public.print_records FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "print_records_admin_update" ON public.print_records;
CREATE POLICY "print_records_admin_update"
  ON public.print_records FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "print_records_admin_delete" ON public.print_records;
CREATE POLICY "print_records_admin_delete"
  ON public.print_records FOR DELETE
  USING (public.is_admin());

-- PRINT PAYMENTS (admin full control; friend reads ONLY own records)
DROP POLICY IF EXISTS "print_payments_select_own_or_admin" ON public.print_payments;
CREATE POLICY "print_payments_select_own_or_admin"
  ON public.print_payments FOR SELECT
  USING (
    public.is_admin()
    OR friend_id = auth.uid()
  );

DROP POLICY IF EXISTS "print_payments_admin_insert" ON public.print_payments;
CREATE POLICY "print_payments_admin_insert"
  ON public.print_payments FOR INSERT
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "print_payments_admin_update" ON public.print_payments;
CREATE POLICY "print_payments_admin_update"
  ON public.print_payments FOR UPDATE
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- AUDIT LOGS (admin read-only; no client deletes or mutations!)
DROP POLICY IF EXISTS "audit_logs_admin_select" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_select"
  ON public.audit_logs FOR SELECT
  USING (public.is_admin());

-- USER ACHIEVEMENTS (own read/insert; admin read all)
DROP POLICY IF EXISTS "achievements_select_own_or_admin" ON public.user_achievements;
CREATE POLICY "achievements_select_own_or_admin"
  ON public.user_achievements FOR SELECT
  USING (user_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS "achievements_insert_own" ON public.user_achievements;
CREATE POLICY "achievements_insert_own"
  ON public.user_achievements FOR INSERT
  WITH CHECK (user_id = auth.uid());
