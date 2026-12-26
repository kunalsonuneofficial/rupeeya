-- ============================================================================
-- RUPEEYA — Migration 003: Strict Per-User Personal Finance & Privacy RLS
-- ============================================================================
-- Separates Personal Finance (per-user, strictly private) from
-- Print Management (Admin manages all Friends; Friends read-only own data).
--
-- Guarantees:
--   1. Every user (Admin AND Friend) can access ONLY their own personal
--      transactions, opening balance, monthly budgets, category budgets,
--      and custom expense categories.
--   2. Admin CANNOT read or modify Friends' personal finance records —
--      NOT even through `audit_logs` or `admin_finance_summary()`.
--   3. Friends CANNOT read or modify Admin's or other Friends' personal finance.
--   4. Zero existing records deleted. Zero Print Management policies weakened.
-- ============================================================================

-- 1. Per-user Opening Balance on profiles (preserves Admin's existing balance)
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS opening_balance_paise BIGINT NOT NULL DEFAULT 0
  CHECK (opening_balance_paise >= 0);

UPDATE public.profiles p
SET opening_balance_paise = s.opening_balance_paise
FROM public.admin_settings s
WHERE s.id = 1
  AND p.role = 'admin'
  AND p.opening_balance_paise = 0
  AND s.opening_balance_paise > 0;

-- 2. Scope `monthly_budgets` per user (preserve existing rows under existing admin)
ALTER TABLE public.monthly_budgets
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;

UPDATE public.monthly_budgets
SET user_id = COALESCE(
  updated_by,
  (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1)
)
WHERE user_id IS NULL;

ALTER TABLE public.monthly_budgets
  ALTER COLUMN user_id SET DEFAULT auth.uid();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.monthly_budgets WHERE user_id IS NULL) THEN
    ALTER TABLE public.monthly_budgets ALTER COLUMN user_id SET NOT NULL;
  END IF;
END $$;

ALTER TABLE public.monthly_budgets
  DROP CONSTRAINT IF EXISTS monthly_budgets_year_month_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_monthly_budgets_user_month_unique
  ON public.monthly_budgets (user_id, year_month);

-- 3. Scope `category_budgets` per user (preserve existing rows under existing admin)
ALTER TABLE public.category_budgets
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE;

UPDATE public.category_budgets
SET user_id = (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1)
WHERE user_id IS NULL;

ALTER TABLE public.category_budgets
  ALTER COLUMN user_id SET DEFAULT auth.uid();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.category_budgets WHERE user_id IS NULL) THEN
    ALTER TABLE public.category_budgets ALTER COLUMN user_id SET NOT NULL;
  END IF;
END $$;

ALTER TABLE public.category_budgets
  DROP CONSTRAINT IF EXISTS category_budgets_year_month_category_id_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_category_budgets_user_month_cat_unique
  ON public.category_budgets (user_id, year_month, category_id);

-- 4. Expense Categories: shared read-only defaults + private per-user custom categories
DROP INDEX IF EXISTS public.idx_expense_categories_name_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_default_unique
  ON public.expense_categories (LOWER(trim(name)))
  WHERE is_default = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_expense_categories_user_unique
  ON public.expense_categories (created_by, LOWER(trim(name)))
  WHERE is_default = FALSE;

DROP POLICY IF EXISTS "expense_categories_admin_all" ON public.expense_categories;
DROP POLICY IF EXISTS "expense_categories_select_default_or_own" ON public.expense_categories;
DROP POLICY IF EXISTS "expense_categories_insert_own" ON public.expense_categories;
DROP POLICY IF EXISTS "expense_categories_update_own" ON public.expense_categories;
DROP POLICY IF EXISTS "expense_categories_delete_own" ON public.expense_categories;

CREATE POLICY "expense_categories_select_default_or_own"
  ON public.expense_categories FOR SELECT
  USING (is_default = TRUE OR created_by = auth.uid());

CREATE POLICY "expense_categories_insert_own"
  ON public.expense_categories FOR INSERT
  WITH CHECK (is_default = FALSE AND created_by = auth.uid());

CREATE POLICY "expense_categories_update_own"
  ON public.expense_categories FOR UPDATE
  USING (is_default = FALSE AND created_by = auth.uid())
  WITH CHECK (is_default = FALSE AND created_by = auth.uid());

CREATE POLICY "expense_categories_delete_own"
  ON public.expense_categories FOR DELETE
  USING (is_default = FALSE AND created_by = auth.uid());

-- 5. Personal Transactions: STRICT self-only (even Admin cannot read Friends' data!)
DROP POLICY IF EXISTS "personal_transactions_admin_all" ON public.personal_transactions;
DROP POLICY IF EXISTS "personal_transactions_self_only" ON public.personal_transactions;

CREATE POLICY "personal_transactions_self_only"
  ON public.personal_transactions FOR ALL
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

-- 6. Monthly Budgets: STRICT self-only
DROP POLICY IF EXISTS "monthly_budgets_admin_all" ON public.monthly_budgets;
DROP POLICY IF EXISTS "monthly_budgets_self_only" ON public.monthly_budgets;

CREATE POLICY "monthly_budgets_self_only"
  ON public.monthly_budgets FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- 7. Category Budgets: STRICT self-only (+ category must be default or own)
DROP POLICY IF EXISTS "category_budgets_admin_all" ON public.category_budgets;
DROP POLICY IF EXISTS "category_budgets_self_only" ON public.category_budgets;

CREATE POLICY "category_budgets_self_only"
  ON public.category_budgets FOR ALL
  USING (user_id = auth.uid())
  WITH CHECK (
    user_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.expense_categories c
      WHERE c.id = category_id
        AND (c.is_default = TRUE OR c.created_by = auth.uid())
    )
  );

-- 8. Tighten Audit Logs so Admin CANNOT inspect Friends' private personal finance payloads
DROP POLICY IF EXISTS "audit_logs_admin_select" ON public.audit_logs;
CREATE POLICY "audit_logs_admin_select"
  ON public.audit_logs FOR SELECT
  USING (
    actor_id = auth.uid()
    OR (
      public.is_admin()
      AND entity_type IN ('print_records', 'print_payments', 'profiles')
    )
  );

-- 9. Per-User Personal Finance Summary RPC (Admin & Friend both use this — STRICT auth.uid())
CREATE OR REPLACE FUNCTION public.personal_finance_summary(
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
  v_uid UUID := auth.uid();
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
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: authentication required.';
  END IF;

  v_week_start := date_trunc('week', p_today::TIMESTAMPTZ)::DATE;
  v_month_start := to_date(p_year_month || '-01', 'YYYY-MM-DD');
  v_month_end := (v_month_start + INTERVAL '1 month' - INTERVAL '1 day')::DATE;
  v_year_start := make_date(EXTRACT(YEAR FROM p_today)::INT, 1, 1);
  v_year_end := make_date(EXTRACT(YEAR FROM p_today)::INT, 12, 31);

  SELECT COALESCE(opening_balance_paise, 0)
  INTO v_opening
  FROM public.profiles
  WHERE id = v_uid;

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
  WHERE deleted_at IS NULL
    AND created_by = v_uid;

  SELECT COALESCE(budget_paise, 0)
  INTO v_monthly_budget
  FROM public.monthly_budgets
  WHERE user_id = v_uid
    AND year_month = p_year_month;

  v_monthly_budget := COALESCE(v_monthly_budget, 0);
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

REVOKE ALL ON FUNCTION public.personal_finance_summary(DATE, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.personal_finance_summary(DATE, TEXT) TO authenticated;

-- Keep legacy RPC safe by delegating strictly to caller-scoped personal_finance_summary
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
BEGIN
  RETURN public.personal_finance_summary(p_today, p_year_month);
END;
$$;

-- Create helpful per-user indexes for fast queries
CREATE INDEX IF NOT EXISTS idx_personal_tx_owner_date
  ON public.personal_transactions (created_by, transaction_date DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_monthly_budgets_user
  ON public.monthly_budgets (user_id, year_month);

CREATE INDEX IF NOT EXISTS idx_category_budgets_user
  ON public.category_budgets (user_id, year_month);
